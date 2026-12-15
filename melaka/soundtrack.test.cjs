const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// Exercise the two real controllers without fetching the external HLS track.
function openBoard(storage) {
  const events = new EventTarget();
  const toggle = { setAttribute(name, value) { this[name] = String(value); } };
  const player = Object.assign(new EventTarget(), {
    dataset: {}, paused: true, currentTime: 2,
    canPlayType: () => 'probably',
    async play() {
      this.paused = false;
      this.dispatchEvent(new Event('playing'));
    },
    pause() { this.paused = true; },
  });
  let now = 0;
  let alarm;
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    body: { append() {} }, createElement: () => ({}),
    getElementById: id => id === 'music' ? toggle : null,
  });
  let audioCtx = null;
  function makeParam(initial = 0) {
    return {
      value: initial,
      setValueAtTime(v) { this.value = v; },
      linearRampToValueAtTime(v) { this.value = v; },
      exponentialRampToValueAtTime(v) { this.value = v; },
      setTargetAtTime(v) { this.value = v; },
    };
  }
  class FakeAudioContext {
    constructor() {
      audioCtx = this;
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.destination = {};
      this.gains = [];
    }
    createGain() {
      const node = { gain: makeParam(1), connect() {}, disconnect() {} };
      this.gains.push(node);
      return node;
    }
    createDynamicsCompressor() {
      return { threshold: makeParam(0), ratio: makeParam(1), connect() {} };
    }
    createBuffer(_, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    createOscillator() {
      return {
        type: 'sine', frequency: makeParam(440), detune: makeParam(0),
        connect() {}, start() {}, stop() {},
      };
    }
    createBufferSource() {
      return {
        buffer: null, loop: false, playbackRate: makeParam(1),
        connect() {}, start() {}, stop() {},
      };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), connect() {} };
    }
    async suspend() { this.state = 'suspended'; }
    async resume() { this.state = 'running'; }
  }
  const page = vm.createContext({
    Audio: function () { return player; },
    AudioContext: FakeAudioContext,
    window: events, addEventListener: events.addEventListener.bind(events),
    document,
    location: { protocol: 'https:' },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    performance: { now: () => now },
    setTimeout(fn, delay) { alarm = () => { now += delay; fn(); }; },
    MutationObserver: class {}, requestAnimationFrame() {}, cancelAnimationFrame() {}, clearTimeout() {}, tip() {},
  });
  for (const file of ['../audio.js', 'soundtrack.js']) {
    vm.runInContext(readFileSync(join(__dirname, file), 'utf8'), page, { filename: file });
  }
  events.dispatchEvent(new Event('harbour-ready'));
  assert.equal(player.paused, true);
  alarm();
  return { player, toggle, effects: page.CityAudio, document, getAudioCtx: () => audioCtx, alarm: () => alarm() };
}

test('music and sound effects can be toggled independently and survive a reload', () => {
  const storage = new Map();
  const { player, effects, toggle } = openBoard(storage);
  assert.equal(player.paused, false);
  effects.setMuted(true);
  assert.equal(player.paused, false);
  assert.equal(openBoard(storage).player.paused, false);
  toggle.onclick();
  assert.equal(player.paused, true);
  assert.equal(effects.muted, true);
  effects.setMuted(false);
  assert.equal(player.paused, true);
  const next = openBoard(storage);
  assert.equal(next.player.src, undefined);
  assert.equal(next.effects.muted, false);
  next.toggle.onclick();
  assert.equal(next.player.paused, false);
  assert.equal(next.toggle['aria-pressed'], 'true');
});

test('the old master mute initializes both controls only once', () => {
  const storage = new Map([['monsoon-sound', 'off']]);
  const { player, effects, toggle } = openBoard(storage);
  assert.equal(player.paused, true);
  assert.equal(effects.muted, true);
  effects.setMuted(false);
  assert.equal(openBoard(storage).player.paused, true);
  toggle.onclick();
  assert.equal(openBoard(storage).player.paused, false);
});

test('a dropped stream resumes from the same position unless the player disabled music', () => {
  const { player, toggle, alarm } = openBoard(new Map());
  player.error = { code: 2 };
  player.currentTime = 19;
  player.dispatchEvent(new Event('error'));
  assert.equal(player.dataset.state, 'error');
  player.currentTime = 0;
  player.duration = 232;
  player.play = async () => {
    player.dispatchEvent(new Event('loadedmetadata'));
    player.paused = false;
    player.dispatchEvent(new Event('playing'));
  };
  alarm();
  assert.equal(player.currentTime, 19);
  assert.equal(player.dataset.state, 'playing');
  player.dispatchEvent(new Event('error'));
  toggle.onclick();
  alarm();
  assert.equal(player.dataset.state, 'muted');
  assert.equal(player.paused, true);
});

test('backgrounding the tab silences both music and sound effects, then resumes together', () => {
  const { player, effects, document, getAudioCtx } = openBoard(new Map());
  effects.unlock();
  const ctx = getAudioCtx();
  assert.equal(ctx.state, 'running');
  assert.equal(ctx.gains[0].gain.value, 0.9);
  assert.equal(effects.cue('dice'), true);

  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(player.paused, true);
  assert.equal(ctx.state, 'suspended');
  assert.equal(ctx.gains[0].gain.value, 0);
  assert.equal(effects.cue('dice'), false);
  assert.equal(effects.log.at(-1).reason, 'hidden');

  // Unmuting while still in background must not leak sound until visible again.
  effects.setMuted(true);
  effects.setMuted(false);
  assert.equal(ctx.gains[0].gain.value, 0);
  assert.equal(effects.cue('coins'), false);

  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(player.paused, false);
  assert.equal(ctx.state, 'running');
  assert.equal(ctx.gains[0].gain.value, 0.9);
  assert.equal(effects.cue('coins'), true);

  // If the user explicitly muted SFX, returning from background must keep SFX silent.
  effects.setMuted(true);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(ctx.gains[0].gain.value, 0);
  assert.equal(effects.cue('dice'), false);
});
