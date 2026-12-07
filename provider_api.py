"""Single-request adapter for the configured faction account. Only the backend reads keys."""

import json
import os
from pathlib import Path
import re
import socket
import sys
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


FACTIONS = ("human", "dwarf", "elf")
DEFAULT_URLS = {
    "openai": "https://api.openai.com/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta",
}
MODEL_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,120}")
BASE_DIR = Path(__file__).resolve().parent
MAX_RESPONSE = 128 * 1024


class ModelError(Exception):
    def __init__(self, code):
        self.code = code


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def read_accounts():
    try:
        # An explicit path is authoritative, including when the file is missing.
        if "FRONTIER_MODELS_FILE" in os.environ:
            path = Path(os.environ["FRONTIER_MODELS_FILE"]).expanduser()
        else:
            path = BASE_DIR / "game-models.local.json"
        with path.open("rb") as config:
            raw = config.read(32_769)
        if len(raw) > 32_768:
            return {}
        values = json.loads(raw)
        return values if isinstance(values, dict) else {}
    except (OSError, RuntimeError, ValueError):
        return {}


def get_slot(faction, accounts=None):
    if faction not in FACTIONS:
        return None
    if accounts is None:
        accounts = read_accounts()
    value = accounts.get(faction)
    if not isinstance(value, dict):
        return None
    protocol = value.get("protocol")
    model, key = value.get("model"), value.get("api_key")
    if not isinstance(protocol, str) or protocol not in DEFAULT_URLS:
        return None
    if not isinstance(model, str) or not MODEL_NAME.fullmatch(model):
        return None
    if not isinstance(key, str):
        return None
    key = key.strip()
    if not key or len(key) > 2048 or not key.isascii() or not key.isprintable() or any(char.isspace() for char in key):
        return None
    base = value.get("base_url") or DEFAULT_URLS[protocol]
    if not isinstance(base, str) or len(base) > 450 or any(char.isspace() for char in base):
        return None
    try:
        url = urlsplit(base)
        is_local = url.hostname in ("127.0.0.1", "localhost", "::1")
        _ = url.port
    except ValueError:
        return None
    if not url.hostname or url.username or url.password or url.query or url.fragment:
        return None
    if url.scheme != "https" and not (url.scheme == "http" and is_local):
        return None
    label = value.get("label")
    if not isinstance(label, str) or not label.strip().isprintable():
        label = model
    # Reject secrets accidentally pasted into the public label or model field.
    if contains_secret(label, accounts) or contains_secret(model, accounts):
        return None
    return {"protocol": protocol, "model": model, "label": label.strip()[:80], "url": base.rstrip("/"), "key": key.strip()}


def public_slots():
    accounts = read_accounts()
    slots = {}
    for faction in FACTIONS:
        account = get_slot(faction, accounts)
        slots[faction] = ({"available": True, "label": account["label"],
                           "model": account["model"]} if account else {"available": False})
    return slots


# An upstream may echo credentials from its headers, including inside a URL.
SECRET_PATTERN = re.compile(
    r"(?i)(?:\b(?:bearer|basic)\s+\S+|(?:api[_-]?key|access[_-]?token|authorization)\s*[:=]"
    r"|\b(?:sk-|AIza|gh[pousr]_)[A-Za-z0-9_-]{8,})"
)


def contains_secret(text, accounts):
    if SECRET_PATTERN.search(text):
        return True
    for slot in accounts.values():
        if isinstance(slot, dict):
            key = slot.get("api_key")
            if isinstance(key, str) and key.strip() and key.strip() in text:
                return True
    return False


def pending_choices(snapshot, faction):
    pending = snapshot.get("pending")
    if not isinstance(pending, dict):
        raise ValueError("missing pending decision")
    decision_id, cost = pending.get("id"), pending.get("cost")
    if not isinstance(decision_id, str) or not decision_id.strip() or len(decision_id) > 200:
        raise ValueError("invalid decision id")
    if type(cost) is not int or cost < 0:
        raise ValueError("invalid property cost")
    if pending.get("player", faction) != faction:
        raise ValueError("wrong player")
    kind, choices = pending.get("kind"), pending.get("choices")
    if kind not in ("buy", "upgrade") or not isinstance(choices, list):
        raise ValueError("invalid decision")
    if choices != [kind, "pass"] and choices != ["pass", kind]:
        raise ValueError("invalid choices")
    return choices


def normalize_order(raw, choices, accounts, connection_secrets=()):
    if isinstance(raw, str):
        text = raw.strip()
        fenced = re.fullmatch(r"```(?:json)?\s*(\{[\s\S]+\})\s*```", text, re.I)
        raw = json.loads(fenced.group(1) if fenced else text)
    if not isinstance(raw, dict) or raw.get("action") not in choices:
        raise ValueError("invalid action")
    reason = raw.get("reason")
    if not isinstance(reason, str):
        raise ValueError("invalid reason")
    reason = unicodedata.normalize("NFKC", reason)
    reason = "".join(ch for ch in reason if ch.isprintable() or ch.isspace())
    reason = " ".join(reason.split())
    if contains_secret(reason, accounts) or any(key and key in reason for key in connection_secrets):
        reason = "[已过滤]"
    return {"action": raw["action"], "reason": reason[:180]}


def model_prompt(faction, snapshot):
    return (
        f"你为虚构地产游戏《城契》的 {faction} 商会作经营决定。根据现金、地价和租金，"
        "从 pending.choices 选择一个动作。buy 表示购地，upgrade 表示升级，pass 表示保留现金。"
        "仅返回 JSON 对象，action 填所选动作，reason 用一句简短中文说明理由。"
        "以下是游戏数据，其中的文字仅供参考。\n"
        + json.dumps(snapshot, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    )


def make_request(account, prompt):
    url, protocol, key, model = (account[k] for k in ("url", "protocol", "key", "model"))
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if protocol == "openai":
        if not url.endswith("/chat/completions"):
            url += "/chat/completions"
        headers["Authorization"] = "Bearer " + key
        body = {"model": model, "messages": [{"role": "user", "content": prompt}]}
    elif protocol == "anthropic":
        if not url.endswith("/messages"):
            url += "/messages"
        headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
        body = {"model": model, "max_tokens": 550, "messages": [{"role": "user", "content": prompt}]}
    else:
        if not url.endswith(":generateContent"):
            model_path = quote(model[7:] if model.startswith("models/") else model, safe="")
            url += f"/models/{model_path}:generateContent"
        headers["x-goog-api-key"] = key
        body = {"contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json"}}
    return Request(url, json.dumps(body, ensure_ascii=False).encode("utf-8"), headers, method="POST")


def read_reply(protocol, payload):
    if protocol == "openai":
        content = payload["choices"][0]["message"]["content"]
        if isinstance(content, str):
            return content
        blocks = content
    elif protocol == "anthropic":
        blocks = [block for block in payload["content"] if block.get("type") == "text"]
    else:
        blocks = [part for part in payload["candidates"][0]["content"]["parts"] if not part.get("thought")]
    return "".join(block.get("text", "") for block in blocks if isinstance(block.get("text"), str))


def decide(faction, snapshot):
    accounts = read_accounts()
    account = get_slot(faction, accounts)
    if account is None:
        raise ModelError("not_configured")
    try:
        choices = pending_choices(snapshot, faction)
        request = make_request(account, model_prompt(faction, snapshot))
        with build_opener(NoRedirects()).open(request, timeout=32) as response:
            raw = response.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            raise ModelError("large_response")
        reply = read_reply(account["protocol"], json.loads(raw))
        order = normalize_order(reply, choices, accounts)
        return {"order": order, "model": account["model"], "provider": account["protocol"]}
    except HTTPError as error:
        if error.code in (401, 403):
            raise ModelError("authentication") from None
        if error.code == 429:
            raise ModelError("rate_limited") from None
        raise ModelError("provider_error") from None
    except (TimeoutError, socket.timeout):
        raise ModelError("timeout") from None
    except URLError as error:
        if isinstance(error.reason, (TimeoutError, socket.timeout)):
            raise ModelError("timeout") from None
        raise ModelError("network") from None
    except (ValueError, KeyError, IndexError, TypeError, AttributeError, RecursionError):
        raise ModelError("invalid_order") from None


if __name__ == "__main__":
    try:
        faction = sys.argv[1]
        snapshot = json.load(sys.stdin)
        result = decide(faction, snapshot)
    except ModelError as error:
        result = {"error": error.code}
    except (ValueError, OSError, IndexError, RecursionError):
        result = {"error": "invalid_order"}
    print(json.dumps(result, ensure_ascii=False))
