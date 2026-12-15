(() => {
  'use strict';

  // 季风商路 sound: every cue is synthesised with Web Audio on the spot, so the single-file
  // game carries no audio files and needs no network. Materials have their own voices:
  // wood (gavel, crates, dice), metal (coins), paper (slips, stamp), weather (wind, rain,
  // thunder) and the ferry horn. Nothing sounds until the first click or key press.
  const KEY = 'monsoon-sound';
  const log = [];
  let ctx = null;
  let master = null;
  let bus = null;
  let cueOutput = null;
  let noiseBuffer = null;
  let unlocked = false;
  let muted = (() => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } })();
  let speed = 1;
  let rainLoop = null;
  let weather = 'clear';
  const last = new Map();
  const listeners = new Set();
  let capture = null;

  const isHidden = () => Boolean(globalThis.document?.hidden);

  function syncVisibility() {
    if (!ctx) return;
    const silent = muted || isHidden();
    if (master) master.gain.setTargetAtTime(silent ? 0 : 0.9, ctx.currentTime, silent ? 0.02 : 0.05);
    if (isHidden()) ctx.suspend?.()?.catch?.(() => {});
    else if (unlocked) ctx.resume?.()?.catch?.(() => {});
  }

  function ensure() {
    if (ctx) return ctx;
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return null;
    ctx = new Context({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = muted || isHidden() ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    bus = ctx.createGain();
    bus.gain.value = 1;
    master.connect(comp);
    comp.connect(bus);
    bus.connect(ctx.destination);
    const length = ctx.sampleRate * 2;
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    return ctx;
  }

  function unlock() {
    if (unlocked) return;
    if (!ensure()) return;
    unlocked = true;
    syncVisibility();
    record('unlock', true, '');
    setWeather(weather);
  }
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });
  globalThis.document?.addEventListener?.('visibilitychange', syncVisibility);

  function record(cue, played, reason, options) {
    const entry = { t: Math.round(performance.now()), cue, played, reason, speed };
    if (options) entry.options = options;
    log.push(entry);
    if (log.length > 600) log.splice(0, log.length - 600);
    listeners.forEach(fn => fn(entry));
  }

  // ---- primitives -----------------------------------------------------------------
  function env(gain, t, attack, hold, release, peak) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  }

  function tone(t, { type = 'sine', freq = 440, to, dur = 0.3, attack = 0.005, peak = 0.2, filter, q = 1, out = cueOutput || master, detune = 0 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    osc.detune.value = detune;
    const gain = ctx.createGain();
    env(gain, t, attack, 0, dur, peak);
    let node = osc;
    if (filter) {
      const biquad = ctx.createBiquadFilter();
      biquad.type = 'lowpass';
      biquad.frequency.value = filter;
      biquad.Q.value = q;
      node.connect(biquad);
      node = biquad;
    }
    node.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + attack + dur + 0.05);
    return gain;
  }

  function noise(t, { dur = 0.2, type = 'bandpass', freq = 1000, to, q = 1, attack = 0.004, hold = 0, peak = 0.3, out = cueOutput || master, rate = 1 }) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    src.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + attack + hold + dur);
    filter.Q.value = q;
    const gain = ctx.createGain();
    env(gain, t, attack, hold, dur, peak);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + attack + hold + dur + 0.05);
    return gain;
  }

  const knock = (t, pitch = 1, level = 1) => {
    noise(t, { dur: 0.07, freq: 1700 * pitch, q: 7, peak: 0.75 * level });
    tone(t, { freq: 230 * pitch, to: 110 * pitch, dur: 0.14, peak: 0.55 * level });
    tone(t, { type: 'triangle', freq: 660 * pitch, to: 520 * pitch, dur: 0.05, peak: 0.25 * level });
  };
  const ping = (t, freq, level = 1) => {
    tone(t, { freq, dur: 0.28, peak: 0.09 * level });
    tone(t, { freq: freq * 2.76, dur: 0.16, peak: 0.045 * level });
    tone(t, { freq: freq * 5.4, dur: 0.07, peak: 0.02 * level });
  };

  // Short original arcade arrangements. Schedule against the audio clock so
  // a slow WebGL frame never changes the beat. The entire band shares a scene fader.
  const scores = {
    drum: [162, 38, [0, 0, 10, 7], [12, 15, 17, 19, 22, 19, 17, 15]],
    boat: [176, 40, [0, 3, 5, 7], [7, 12, 14, 15, 19, 17, 14, 19]],
    tea: [154, 41, [0, 5, 7, 0], [12, 16, 19, 21, 24, 21, 19, 16]],
    storm: [168, 36, [0, 8, 5, 7], [12, 13, 19, 17, 15, 13, 12, 7]],
    trade: [160, 38, [0, 5, 7, 0], [12, 14, 16, 19, 24, 19, 16, 14]],
    finale: [168, 39, [0, 7, 9, 5], [12, 19, 21, 24, 23, 19, 16, 24]],
  };
  function arcadeScore(t, { theme = 'drum', seconds = 5, variation = 0 }) {
    const [bpm, key, roots, melody] = scores[theme] || scores.drum;
    const length = Math.min(9, Math.max(1, seconds));
    const eighth = 30 / bpm;
    const notes = Math.floor((length - .22) / eighth);
    const hz = midi => 440 * 2 ** ((midi - 69) / 12);
    const out = ctx.createGain();
    out.connect(cueOutput || master);
    out.gain.setValueAtTime(.001, t);
    out.gain.linearRampToValueAtTime(.73, t + .075);
    out.gain.setValueAtTime(.73, t + length - .22);
    out.gain.exponentialRampToValueAtTime(.001, t + length);
    const play = (time, pitch, type, dur, peak, filter, detune = 0) =>
      tone(time, { freq: hz(pitch), type, dur, peak, filter, detune, out });
    const crash = at => noise(at, { type: 'highpass', freq: 4600, dur: .56, peak: .13, out });
    const kick = at => {
      tone(at, { freq: 162, to: 45, dur: .15, peak: .56, out });
      tone(at, { freq: 53, dur: .21, peak: .25, out });
      noise(at, { dur: .035, freq: 2500, peak: .16, out });
    };
    const snare = at => {
      noise(at, { freq: 2300, q: .62, dur: .19, peak: .44, out });
      tone(at, { freq: 248, to: 172, type: 'triangle', dur: .12, peak: .22, out });
    };
    for (let i = 0; i < notes; i++) {
      const at = t + i * eighth, beat = i % 8;
      const root = key + roots[Math.floor(i / 4) % 4];
      if (beat === 0 || beat === 3 || beat === 4 || beat === 7) kick(at);
      if (beat === 2 || beat === 6 || i === notes - 2) snare(at);
      if (i % 16 === 0) crash(at);
      noise(at, { type: 'highpass', freq: 6800, dur: beat % 2 ? .094 : .046, peak: beat % 2 ? .12 : .06, out });
      // A palm-muted fifth against a moving electric bass.
      play(at, root + (beat === 7 ? 7 : 0), 'triangle', .24, .31);
      if ([0, 2, 3, 4, 6].includes(beat)) {
        const ring = beat % 4 ? .13 : .38;
        for (const interval of [12, 19, 24]) play(at, root + interval, 'sawtooth', ring, .083, 1600, interval - 18);
      }
      const hook = melody[(beat + (variation ? 4 : 0)) % 8] + key + 12;
      if (beat !== 1 && beat !== 5) {
        const duration = beat % 4 ? .22 : .42;
        play(at, hook, 'square', duration, .095, 2900);
        play(at, hook + 12, 'triangle', duration, .074, 4000, 6);
        play(at + eighth * .75, hook, 'sine', .21, .038);
      }
      if (i === notes - 3 || i === notes - 2) snare(at + eighth / 2);
    }
    const end = t + notes * eighth;
    kick(end);
    crash(end);
    for (const interval of [0, 12, 19, 24, 36]) play(end, key + interval, 'sawtooth', .5, .105, 2100);
  }

  const voices = {
    arcadeScore,
    paddle: (t, { hit }) => {
      knock(t, hit ? .72 : .49, .68);
      noise(t, { freq: 1400, to: 430, q: .68, dur: .4, peak: .25 });
    },
    pour: (t, { hit }) => {
      noise(t, { freq: 700, to: 2150, q: 2, dur: .24, attack: .05, peak: .23 });
      ping(t + .075, hit ? 1350 : 480, 1.5);
    },
    festivalDrum: (t, { hit }) => {
      const pitch = hit ? 1 : 1.65;
      const tail = hit ? .54 : .13;
      tone(t, { freq: 182 * pitch, to: 65 * pitch, dur: tail, peak: .7 });
      tone(t, { type: 'triangle', freq: 296 * pitch, to: 132 * pitch, dur: tail * .77, peak: .24 });
      noise(t, { dur: .084, freq: 1200 * pitch, q: 1.4, peak: .55 });
      if (hit) ping(t + .035, 1175, 1.2);
    },
    swoosh: t => noise(t, { dur: 0.5, freq: 380, to: 1500, q: 0.8, attack: 0.18, peak: 0.07 }),
    lever: t => {
      noise(t, { dur: 0.16, freq: 640, to: 980, q: 4, attack: 0.035, peak: 0.16 });
      tone(t + 0.095, { type: 'triangle', freq: 460, to: 390, dur: 0.09, peak: 0.12 });
    },
    gavel: t => {
      knock(t, 0.94, 1);
      tone(t, { freq: 78, to: 46, dur: 0.17, peak: 0.33 });
      noise(t + 0.03, { type: 'lowpass', dur: 0.15, freq: 420, attack: 0.02, peak: 0.14 });
    },
    lights: t => {
      noise(t, { dur: 0.03, freq: 3000, q: 4, peak: 0.12 });
      [392, 493.9, 587.3, 784].forEach((freq, i) => tone(t + 0.03 + i * 0.07, { type: 'triangle', freq, dur: 1.1, attack: 0.12, peak: 0.05, filter: 2200 }));
    },
    coins: t => { for (let i = 0; i < 6; i++) ping(t + i * 0.055 + Math.random() * 0.03, 2500 + Math.random() * 1500, 1 - i * 0.08); },
    coinsOut: t => { for (let i = 0; i < 5; i++) ping(t + i * 0.09, 3400 - i * 380, 0.9 - i * 0.1); tone(t + 0.46, { freq: 160, to: 90, dur: 0.12, peak: 0.18 }); },
    chime: t => { ping(t, 1568, 1.4); ping(t + 0.12, 2093, 1.2); },
    wind: t => {
      const g = noise(t, { dur: 1.25, freq: 320, to: 760, q: 1.4, attack: 0.35, hold: 0.25, peak: 0.42 });
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.value = 0.12;
      lfo.connect(depth);
      depth.connect(g.gain);
      lfo.start(t);
      lfo.stop(t + 2);
      noise(t + 0.1, { dur: 1.1, type: 'highpass', freq: 2400, attack: 0.4, peak: 0.05 });
    },
    flap: t => { for (let i = 0; i < 7; i++) noise(t + i * 0.075 + Math.random() * 0.02, { dur: 0.05, type: 'highpass', freq: 700, peak: 0.22 - i * 0.02 }); },
    tear: t => {
      for (let i = 0; i < 16; i++) noise(t + i * 0.018 + Math.random() * 0.01, { dur: 0.03, type: 'bandpass', freq: 1800 + Math.random() * 2400, q: 2, peak: 0.32 });
      noise(t, { dur: 0.35, type: 'highpass', freq: 1500, attack: 0.02, peak: 0.12 });
    },
    paper: t => { noise(t, { dur: 0.22, type: 'highpass', freq: 2800, to: 6000, attack: 0.05, peak: 0.16 }); noise(t + 0.2, { dur: 0.06, freq: 900, q: 2, peak: 0.12 }); },
    slipHook: t => {
      tone(t, { type: 'triangle', freq: 590, to: 265, dur: 0.075, peak: 0.20 });
      noise(t + 0.024, { dur: 0.06, freq: 1300, q: 4, peak: 0.24 });
    },
    stamp: t => {
      tone(t, { freq: 142, to: 58, dur: 0.18, peak: 0.72 });
      noise(t, { dur: 0.095, type: 'lowpass', freq: 680, peak: 0.45 });
      noise(t + 0.008, { dur: 0.05, freq: 2960, q: 2, peak: 0.22 });
      noise(t + 0.13, { dur: 0.12, type: 'highpass', freq: 3080, attack: 0.022, peak: 0.08 });
    },
    rain: t => noise(t, { dur: 2.2, type: 'highpass', freq: 900, attack: 0.6, hold: 0.6, peak: 0.12 }),
    thunder: t => { noise(t, { dur: 2.4, type: 'lowpass', freq: 220, attack: 0.05, peak: 0.65, rate: 0.5 }); noise(t + 0.05, { dur: 0.3, type: 'lowpass', freq: 1400, peak: 0.2 }); },
    horn: t => { [98, 147].forEach(freq => tone(t, { type: 'sawtooth', freq, dur: 1.2, attack: 0.12, peak: 0.07, filter: 520, q: 2 })); tone(t + 1.0, { type: 'sawtooth', freq: 98, dur: 0.5, attack: 0.05, peak: 0.04, filter: 420 }); },
    crate: t => { tone(t, { type: 'triangle', freq: 310, to: 260, dur: 0.4, attack: 0.08, peak: 0.05 }); knock(t + 0.32, 0.55, 0.6); },
    thud: t => { tone(t, { freq: 95, to: 50, dur: 0.18, peak: 0.6 }); noise(t, { dur: 0.06, type: 'lowpass', freq: 500, peak: 0.3 }); },
    build: t => { for (let i = 0; i < 3; i++) knock(t + i * 0.16, 1.3, 0.55); },
    gate: t => { tone(t, { type: 'sawtooth', freq: 180, to: 140, dur: 0.3, attack: 0.05, peak: 0.04, filter: 900 }); knock(t + 0.24, 0.8, 0.5); },
    shutter: t => {
      const g = noise(t, { dur: 0.7, freq: 900, q: 1.5, attack: 0.05, hold: 0.25, peak: 0.22 });
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 28;
      depth.gain.value = 0.15;
      lfo.connect(depth); depth.connect(g.gain);
      lfo.start(t); lfo.stop(t + 1.1);
      knock(t + 0.95, 0.7, 0.7);
    },
    fall: t => [523, 440, 349, 262].forEach((freq, i) => tone(t + i * 0.16, { type: 'triangle', freq, dur: 0.35, peak: 0.07, filter: 1800 })),
    lantern: t => [880, 1174.7, 1318.5].forEach((freq, i) => ping(t + i * 0.11, freq, 1.2)),
    finale: t => { tone(t, { freq: 110, dur: 3, attack: 0.01, peak: 0.3 }); tone(t, { freq: 264, dur: 2.2, peak: 0.1 }); tone(t, { freq: 418, dur: 1.4, peak: 0.06 }); noise(t, { dur: 0.3, type: 'lowpass', freq: 600, peak: 0.2 }); },
    tick: t => knock(t, 2.2, 0.22),
    dice: t => { for (let i = 0; i < 7; i++) knock(t + i * 0.045 + Math.random() * 0.03, 2.6 + Math.random() * 0.6, 0.18); },
    step: t => knock(t, 1.9, 0.07),
    land: t => { knock(t, 1.2, 0.3); tone(t, { freq: 140, to: 80, dur: 0.12, peak: 0.12 }); },
  };

  // At 4× and 8× the same cue may not repeat within a window, and walking steps go quiet.
  function gate(name) {
    const now = performance.now();
    if (speed >= 4 && (name === 'step' || name === 'swoosh')) return 'fast-play';
    if (['festivalDrum', 'paddle', 'pour', 'arcadeScore'].includes(name)) return '';
    const gap = name === 'step' ? 60 : speed >= 8 ? 900 : speed >= 4 ? 500 : 0;
    if (gap && now - (last.get(name) || -Infinity) < gap) return 'rate-limit';
    last.set(name, now);
    return '';
  }

  function cue(name, options = {}) {
    if (!voices[name]) return false;
    if (options.speed) speed = options.speed;
    if (!unlocked) { if (name !== 'step') record(name, false, 'locked'); return false; }
    if (muted) { if (name !== 'step') record(name, false, 'muted'); return false; }
    if (isHidden()) { if (name !== 'step') record(name, false, 'hidden'); return false; }
    const blocked = gate(name);
    if (blocked) { if (name !== 'step') record(name, false, blocked); return false; }
    const previousOutput = cueOutput;
    cueOutput = options.output || null;
    try {
      voices[name](ctx.currentTime + 0.01, options);
      const { output, ...params } = options;
      if (name !== 'step') record(name, true, '', params);
      return true;
    } catch (error) {
      record(name, false, String(error.message || error));
      return false;
    } finally {
      cueOutput = previousOutput;
    }
  }

  // Voices that belong to a cut share a fader so an interrupted gust, jingle or stamp fades
  // out with the shot. Board ambience and dice stay on the main bus.
  function scene() {
    let output = null;
    return {
      cue(name, options) {
        if (unlocked && !muted && !isHidden() && !output) {
          output = ctx.createGain();
          output.connect(master);
        }
        return cue(name, { ...options, output });
      },
      stop() {
        if (!output) return;
        const channel = output;
        output = null;
        const at = ctx.currentTime;
        channel.gain.setValueAtTime(channel.gain.value, at);
        channel.gain.linearRampToValueAtTime(0, at + 0.06);
        setTimeout(() => channel.disconnect(), 100);
      },
    };
  }

  // Monsoon rain as a quiet loop under everything while it rains.
  function setWeather(kind) {
    weather = kind;
    if (!ctx || !unlocked) return;
    const wet = kind === 'rain';
    if (wet && !rainLoop) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7000;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 1.5);
      src.connect(hp); hp.connect(lp); lp.connect(gain); gain.connect(master);
      src.start();
      rainLoop = { src, gain };
      record('rain-loop', true, '');
    } else if (!wet && rainLoop) {
      const { src, gain } = rainLoop;
      gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4);
      src.stop(ctx.currentTime + 2);
      rainLoop = null;
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    try { localStorage.setItem(KEY, muted ? 'off' : 'on'); } catch { /* storage may be unavailable */ }
    if (master) master.gain.setTargetAtTime(muted || isHidden() ? 0 : 0.9, ctx.currentTime, 0.05);
    record(muted ? 'mute' : 'unmute', true, '');
  }

  // Test hook: record what the game actually plays (the mixed output) as WebM/Opus.
  function startCapture() {
    if (!ensure() || !globalThis.MediaRecorder) return false;
    const dest = ctx.createMediaStreamDestination();
    bus.connect(dest);
    const chunks = [];
    const recorder = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = event => event.data.size && chunks.push(event.data);
    recorder.start(250);
    capture = { recorder, chunks, dest, started: performance.now() };
    return true;
  }

  function stopCapture() {
    if (!capture) return Promise.resolve(null);
    const { recorder, chunks, dest } = capture;
    capture = null;
    return new Promise(resolve => {
      recorder.onstop = async () => {
        bus.disconnect(dest);
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        resolve({ data: btoa(binary), size: bytes.length, lead: 0 });
      };
      recorder.stop();
    });
  }

  // Test hook for frame-stepped recordings: render a list of played cues ({t ms, cue}) through
  // the same voices into an offline buffer and return it as 16-bit WAV (base64).
  async function renderOffline(entries, seconds, origin = 0) {
    const Offline = globalThis.OfflineAudioContext;
    if (!Offline) return null;
    const rate = 44100;
    const offline = new Offline(2, Math.ceil(rate * seconds), rate);
    const saved = [ctx, master, bus, noiseBuffer];
    ensure();
    const sharedNoise = noiseBuffer;
    ctx = offline;
    master = offline.createGain();
    master.gain.value = 0.9;
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(offline.destination);
    noiseBuffer = offline.createBuffer(1, sharedNoise.length, sharedNoise.sampleRate);
    noiseBuffer.copyToChannel(sharedNoise.getChannelData(0), 0);
    let wet = false;
    try {
      for (const entry of entries) {
        const at = (entry.t - origin) / 1000;
        if (at < 0 || at > seconds) continue;
        if (entry.cue === 'rain-loop') wet = at;
        else if (voices[entry.cue]) voices[entry.cue](at + 0.01, entry.options || {});
      }
      if (wet !== false) {
        const src = offline.createBufferSource();
        src.buffer = noiseBuffer; src.loop = true;
        const hp = offline.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1100;
        const gain = offline.createGain(); gain.gain.setValueAtTime(0.0001, wet); gain.gain.linearRampToValueAtTime(0.05, wet + 1.5);
        src.connect(hp); hp.connect(gain); gain.connect(master); src.start(wet);
      }
    } finally {
      [ctx, master, bus, noiseBuffer] = saved;
    }
    const buffer = await offline.startRendering();
    const frames = buffer.length;
    const out = new DataView(new ArrayBuffer(44 + frames * 4));
    const text = (o, str) => { for (let i = 0; i < str.length; i++) out.setUint8(o + i, str.charCodeAt(i)); };
    text(0, 'RIFF'); out.setUint32(4, 36 + frames * 4, true); text(8, 'WAVE'); text(12, 'fmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, rate, true);
    out.setUint32(28, rate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); text(36, 'data'); out.setUint32(40, frames * 4, true);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    for (let i = 0; i < frames; i++) {
      out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true);
      out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true);
    }
    const bytes = new Uint8Array(out.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  globalThis.CityAudio = {
    cue, scene, setMuted, setWeather, startCapture, stopCapture, unlock, renderOffline,
    setSpeed(value) { speed = value; },
    onCue(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get muted() { return muted; },
    get unlocked() { return unlocked; },
    get state() { return ctx?.state || 'none'; },
    log,
  };
})();
