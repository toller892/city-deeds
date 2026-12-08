"""Serve 季风商路 on loopback and relay property decisions to configured providers."""

import argparse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit
from uuid import uuid4

import provider_api


INDEX = Path(__file__).resolve().with_name("index.html")
# Loose assets the page may reference when it is not fully inlined; nothing else is served.
ASSETS = {"/straits-panorama.jpg": ("straits-panorama.jpg", "image/jpeg")}
LOOPBACK = "127.0.0.1"
CLI_PROVIDERS = ("codex", "claude")
PROVIDERS = (*CLI_PROVIDERS, "api")
FACTIONS = provider_api.FACTIONS
MODELS = {
    "api": ("default",),
    "codex": ("default", "gpt-6.2-sol", "gpt-6.2-astra"),
    "claude": ("default", "sonnet", "opus", "haiku"),
}
# A 20-seat snapshot with 64 tiles stays well below this; the prompt itself is summarized.
BODY_LIMIT = 128 * 1024
OUTPUT_LIMIT = 64 * 1024
PROCESS_TIMEOUT = 50
# Each seat runs its own provider independently, but only one decision per seat at a time,
# and a bounded number of model processes overall.
PROVIDER_SLOTS = threading.BoundedSemaphore(8)
SEAT_LOCKS = {faction: threading.Lock() for faction in FACTIONS}
CLAUDE_CONNECTION_SETTINGS = (
    "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL",
    "ANTHROPIC_DEFAULT_SONNET_MODEL", "ANTHROPIC_DEFAULT_OPUS_MODEL",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL", "ANTHROPIC_MODEL",
)


class BridgeError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class ClientDisconnected(Exception):
    pass


def cli_path(provider):
    home = Path.home()
    search_path = [part for part in os.get_exec_path() if os.path.isabs(part)]
    search_path.extend((str(home / ".local/bin"), str(home / ".npm-global/bin"),
                        "/opt/homebrew/bin", "/usr/local/bin"))
    executable = shutil.which(provider, path=os.pathsep.join(search_path))
    if executable or provider != "codex":
        return executable

    for applications in (Path("/Applications"), home / "Applications"):
        for app_binary in (
            "ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
            "Codex.app/Contents/Resources/codex",
        ):
            executable = shutil.which(str(applications / app_binary))
            if executable:
                return executable
    return None


def parse_json(raw):
    def invalid_constant(_value):
        raise ValueError("Invalid JSON constant")

    return json.loads(raw.decode("utf-8"), parse_constant=invalid_constant)


def decision_schema(choices):
    return {
        "type": "object",
        "properties": {
            "action": {"type": "string", "enum": choices},
            "reason": {"type": "string"},
        },
        "required": ["action", "reason"],
        "additionalProperties": False,
    }


def provider_command(executable, provider, model, schema, directory):
    use_explicit_model = model != "default"
    if provider == "codex":
        schema_file = directory / "decision-schema.json"
        schema_file.write_text(json.dumps(schema), encoding="utf-8")
        command = [
            executable, "-a", "never", "exec", "--ignore-user-config", "--ignore-rules",
            "--sandbox", "read-only", "--ephemeral", "--skip-git-repo-check",
            "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "hooks", "--disable", "multi_agent",
            "--disable", "multi_agent_v2", "--disable", "plugins",
            "-c", 'web_search="disabled"', "-c", "mcp_servers={}", "-c", 'model_reasoning_effort="low"',
            "--output-schema", str(schema_file),
            "--output-last-message", str(directory / "decision.json"),
        ]
        if use_explicit_model:
            command.extend(("-m", model))
        return [*command, "-"]

    command = [
        executable, "-p", "--restricted", "--safe-mode", "--strict-mcp-config",
        "--tools", "", "--permission-mode", "dontAsk", "--permission-prompts", "none",
        "--no-session-persistence", "--output-format", "json", "--json-schema",
        json.dumps(schema),
    ]
    if use_explicit_model:
        command.extend(("--model", model))
    return command


def claude_connection_settings(environment):
    settings_path = Path(environment.get("CLAUDE_CONFIG_DIR", Path.home() / ".claude")) / "settings.json"
    try:
        settings = parse_json(settings_path.read_bytes())
        values = settings.get("env", {})
        return {key: values[key] for key in CLAUDE_CONNECTION_SETTINGS if isinstance(values.get(key), str)}
    except (OSError, ValueError, AttributeError):
        return {}


def provider_environment(provider, directory):
    # Preserve only settings used to connect to the user's existing provider.
    # Claude restricted mode would ignore these in the settings file itself.
    config_path = "CODEX_HOME" if provider == "codex" else "CLAUDE_CONFIG_DIR"
    allowed = (
        "HOME", "USER", "LOGNAME", "PATH", "LANG", "LC_ALL", "LC_CTYPE", config_path,
        "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY", "https_proxy", "http_proxy",
        "all_proxy", "no_proxy", "SSL_CERT_FILE", "SSL_CERT_DIR",
    )
    environment = {key: os.environ[key] for key in allowed if key in os.environ}
    if config_path in environment:
        environment[config_path] = str(Path(environment[config_path]).expanduser().resolve())
    if provider == "claude":
        environment.update(claude_connection_settings(environment))
        environment.update({key: os.environ[key] for key in CLAUDE_CONNECTION_SETTINGS if key in os.environ})
    elif provider == "codex" and "OPENAI_API_KEY" in os.environ:
        environment["OPENAI_API_KEY"] = os.environ["OPENAI_API_KEY"]
    if provider == "api" and "FRONTIER_MODELS_FILE" in os.environ:
        environment["FRONTIER_MODELS_FILE"] = str(Path(os.environ["FRONTIER_MODELS_FILE"]).expanduser().resolve())
    environment["TMPDIR"] = str(directory)
    return environment


def run_provider(command, prompt, provider, directory, environment, client=None):
    # A file on stdin keeps reading stdout independent of the CLI's input timing.
    with tempfile.TemporaryFile(dir=directory) as stdin:
        stdin.write(prompt.encode("utf-8"))
        stdin.seek(0)
        deadline = time.monotonic() + PROCESS_TIMEOUT
        with subprocess.Popen(
            command, cwd=directory, env=environment,
            stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            start_new_session=True,
        ) as process:
            try:
                output = bytearray()
                with selectors.DefaultSelector() as ready:
                    ready.register(process.stdout, selectors.EVENT_READ, "model")
                    if client is not None:
                        ready.register(client, selectors.EVENT_READ, "client")
                    while True:
                        remaining = deadline - time.monotonic()
                        if remaining <= 0:
                            raise subprocess.TimeoutExpired(command, PROCESS_TIMEOUT)
                        readable = {key.data for key, _ in ready.select(remaining)}
                        if not readable:
                            raise subprocess.TimeoutExpired(command, PROCESS_TIMEOUT)
                        if "client" in readable:
                            try:
                                if not client.recv(1, socket.MSG_PEEK):
                                    raise ClientDisconnected()
                            except OSError as error:
                                raise ClientDisconnected() from error
                            ready.unregister(client)
                        if "model" not in readable:
                            continue
                        if not (chunk := os.read(process.stdout.fileno(), 8192)):
                            break
                        output.extend(chunk)
                        if len(output) > OUTPUT_LIMIT:
                            raise ValueError("Provider output exceeds limit")
                if process.wait(timeout=max(0, deadline - time.monotonic())):
                    if provider == "claude" and output:
                        try:
                            envelope = parse_json(output)
                            if isinstance(envelope, dict):
                                message = str(envelope.get("result", "")).lower()
                                if any(word in message for word in ("rate limit", "rate_limit", "429", "overloaded")):
                                    raise BridgeError(HTTPStatus.TOO_MANY_REQUESTS, "模型服务当前限流。")
                        except (ValueError, RecursionError):
                            pass
                    raise BridgeError(HTTPStatus.BAD_GATEWAY, "模型命令失败，请检查本机 CLI 登录和模型名称。")
                return bytes(output)
            except BaseException:
                # Kill the session's process group so helper processes cannot outlive a failed turn.
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                raise


def model_decision(executable, provider, model, faction, snapshot, client=None):
    choices = snapshot["pending"]["choices"]
    schema = decision_schema(choices)
    prompt = provider_api.model_prompt(faction, snapshot)
    try:
        with tempfile.TemporaryDirectory(prefix="city-deeds-cli-") as temp:
            directory = Path(temp).resolve()
            command = provider_command(executable, provider, model, schema, directory)
            environment = provider_environment(provider, directory)
            stdout = run_provider(command, prompt, provider, directory, environment, client)
            if provider == "codex":
                with (directory / "decision.json").open("rb") as result:
                    raw = result.read(OUTPUT_LIMIT + 1)
                if len(raw) > OUTPUT_LIMIT:
                    raise ValueError("Provider output exceeds limit")
                decision = parse_json(raw)
            else:
                envelope = parse_json(stdout)
                if not isinstance(envelope, dict) or envelope.get("is_error"):
                    raise ValueError("Invalid provider response")
                decision = envelope.get("structured_output")
                if decision is None:
                    result = envelope.get("result")
                    if not isinstance(result, str):
                        raise ValueError("Missing provider response")
                    decision = parse_json(result.encode("utf-8"))
            accounts = provider_api.read_accounts()
            connection_secrets = [environment.get(name) for name in (
                "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN",
            )]
            order = provider_api.normalize_order(decision, choices, accounts, connection_secrets)
            return {"order": order, "model": model, "service": provider, "source": "cli"}
    except subprocess.TimeoutExpired:
        raise BridgeError(HTTPStatus.GATEWAY_TIMEOUT, "模型响应超时。") from None
    except (OSError, ValueError, RecursionError, TypeError):
        raise BridgeError(HTTPStatus.BAD_GATEWAY, "无法读取有效的模型决策。") from None


def configured_model_decision(faction, snapshot, client):
    snapshot_json = json.dumps(snapshot, allow_nan=False, separators=(",", ":"))
    try:
        with tempfile.TemporaryDirectory(prefix="city-deeds-api-") as temp:
            directory = Path(temp).resolve()
            command = [sys.executable, str(INDEX.with_name("provider_api.py")), faction]
            environment = provider_environment("api", directory)
            stdout = run_provider(command, snapshot_json, "api", directory, environment, client)
        result = parse_json(stdout)
        if not isinstance(result, dict):
            raise ValueError("invalid adapter response")
        if "error" in result:
            error_status, message = {
                "not_configured": (503, "该席位还没有完成模型配置。"),
                "authentication": (401, "服务商拒绝了身份验证，请核对该席位的本机配置。"),
                "rate_limited": (429, "服务商当前限流。"),
                "timeout": (504, "模型服务响应超时。"),
                "network": (502, "无法连接该席位的模型服务。"),
                "large_response": (502, "模型回复过长。"),
                "invalid_order": (422, "模型回复未包含当前允许的经营决定。"),
            }.get(result["error"], (502, "模型服务未返回可用结果。"))
            raise BridgeError(error_status, message)
        return {"order": result["order"], "model": result["model"], "service": result["provider"], "source": "api"}
    except subprocess.TimeoutExpired:
        raise BridgeError(HTTPStatus.GATEWAY_TIMEOUT, "模型服务响应超时。") from None
    except (OSError, ValueError, KeyError, TypeError, RecursionError):
        raise BridgeError(HTTPStatus.BAD_GATEWAY, "无法读取有效的模型决策。") from None


class Handler(BaseHTTPRequestHandler):
    timeout = 8

    def log_message(self, _format, *_args):
        # Never log URL parameters, browser data or CLI output.
        pass

    def check_host(self):
        port = self.server.server_port
        hosts = (LOOPBACK, "localhost") if port == 80 else (f"{LOOPBACK}:{port}", f"localhost:{port}")
        supplied = self.headers.get_all("Host", [])
        if len(supplied) != 1 or supplied[0] not in hosts:
            raise BridgeError(HTTPStatus.FORBIDDEN, "请通过本地服务地址打开游戏。")
        return supplied[0]

    def send_body(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_body(status, "application/json; charset=utf-8", body)

    def send_error(self, code, message=None, explain=None):
        self.send_json(code, {"error": "请求格式或方法无效。"})

    def do_GET(self):
        try:
            self.check_host()
            # Query strings such as /?seed=7&players=20 are read by the page itself.
            path = urlsplit(self.path).path
            if path == "/api/health":
                self.send_json(HTTPStatus.OK, {"providers": {
                    provider: cli_path(provider) is not None for provider in CLI_PROVIDERS
                }, "slots": provider_api.public_slots()})
            elif path in ASSETS:
                name, content_type = ASSETS[path]
                try:
                    asset = INDEX.with_name(name).read_bytes()
                except OSError:
                    raise BridgeError(HTTPStatus.NOT_FOUND, "未找到此地址。") from None
                self.send_body(HTTPStatus.OK, content_type, asset)
            elif path in ("/", "/index.html"):
                try:
                    page = INDEX.read_bytes()
                except OSError:
                    raise BridgeError(HTTPStatus.NOT_FOUND, "尚未找到打包的 index.html。") from None
                self.send_body(HTTPStatus.OK, "text/html; charset=utf-8", page)
            else:
                raise BridgeError(HTTPStatus.NOT_FOUND, "未找到此地址。")
        except BridgeError as error:
            self.send_json(error.status, {"error": str(error)})

    do_HEAD = do_GET

    def read_decision_request(self):
        if self.headers.get_content_type() != "application/json":
            raise BridgeError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "请发送 application/json。")
        if self.headers.get_all("Transfer-Encoding"):
            raise BridgeError(HTTPStatus.BAD_REQUEST, "请求必须指定固定的内容长度。")
        lengths = self.headers.get_all("Content-Length", [])
        if not lengths:
            raise BridgeError(HTTPStatus.LENGTH_REQUIRED, "请求缺少内容长度。")
        if len(lengths) != 1 or not re.fullmatch(r"[0-9]+", lengths[0]):
            raise BridgeError(HTTPStatus.BAD_REQUEST, "请求内容长度无效。")
        length_text = lengths[0].lstrip("0") or "0"
        if len(length_text) > len(str(BODY_LIMIT)) or int(length_text) > BODY_LIMIT:
            raise BridgeError(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "对局数据过大。")
        length = int(length_text)
        try:
            body = self.rfile.read(length)
        except TimeoutError:
            raise BridgeError(HTTPStatus.REQUEST_TIMEOUT, "读取请求超时。") from None
        try:
            if len(body) != length:
                raise ValueError("Incomplete body")
            data = parse_json(body)
            if not isinstance(data, dict) or data.keys() != {"provider", "model", "faction", "snapshot"}:
                raise ValueError("Invalid request fields")
            if not isinstance(data["snapshot"], dict):
                raise ValueError("Invalid snapshot")
            provider_api.pending_choices(data["snapshot"], data["faction"])
            json.dumps(data["snapshot"], allow_nan=False)
        except (ValueError, RecursionError):
            raise BridgeError(HTTPStatus.BAD_REQUEST, "请求或对局数据格式无效。") from None
        if data["provider"] not in PROVIDERS:
            raise BridgeError(HTTPStatus.BAD_REQUEST, "模型服务商无效。")
        model = data["model"]
        if model not in MODELS[data["provider"]]:
            raise BridgeError(HTTPStatus.BAD_REQUEST, "模型名称无效。")
        if data["faction"] not in FACTIONS:
            raise BridgeError(HTTPStatus.BAD_REQUEST, "席位无效。")
        return data["provider"], model, data["faction"], data["snapshot"]

    def do_POST(self):
        try:
            host = self.check_host()
            if self.headers.get_all("Origin", []) != [f"http://{host}"]:
                raise BridgeError(HTTPStatus.FORBIDDEN, "模型请求必须来自同一个本地游戏页面。")
            if urlsplit(self.path).path != "/api/decision":
                raise BridgeError(HTTPStatus.NOT_FOUND, "未找到此地址。")
            provider, model, faction, snapshot = self.read_decision_request()
            executable = cli_path(provider) if provider in CLI_PROVIDERS else None
            if provider in CLI_PROVIDERS and not executable:
                raise BridgeError(HTTPStatus.SERVICE_UNAVAILABLE, "在本机未找到对应的模型 CLI。")
            seat = SEAT_LOCKS[faction]
            if not seat.acquire(blocking=False):
                raise BridgeError(HTTPStatus.CONFLICT, "该席位已有一个决定在进行。")
            try:
                if not PROVIDER_SLOTS.acquire(timeout=1.5):
                    raise BridgeError(HTTPStatus.SERVICE_UNAVAILABLE, "模型桥接正忙，请稍后重试。")
                try:
                    if provider == "api":
                        decision = configured_model_decision(faction, snapshot, self.connection)
                    else:
                        decision = model_decision(executable, provider, model, faction, snapshot, self.connection)
                finally:
                    PROVIDER_SLOTS.release()
            finally:
                seat.release()
            decision["faction"] = faction
            decision["requestId"] = uuid4().hex[:12]
            self.send_json(HTTPStatus.OK, decision)
        except (ClientDisconnected, BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except BridgeError as error:
            try:
                self.send_json(error.status, {"error": str(error)})
            except (BrokenPipeError, ConnectionResetError):
                self.close_connection = True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8767, help="本地端口，默认 8767")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口须在 0 到 65535 之间。")
    try:
        server = ThreadingHTTPServer((LOOPBACK, args.port), Handler)
    except OSError:
        parser.exit(1, "无法启动本地服务，请检查端口是否已占用。\n")
    with server:
        print(f"季风商路已启动：http://{LOOPBACK}:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
