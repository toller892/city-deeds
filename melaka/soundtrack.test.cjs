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
  const page = vm.createContext({
    Audio: function () { return player; },
    window: events, addEventListener: events.addEventListener.bind(events),
    document: Object.assign(new EventTarget(), {
      body: { append() {} }, createElement: () => ({}),
      getElementById: id => id === 'music' ? toggle : null,
    }),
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
  return { player, toggle, effects: page.CityAudio, alarm: () => alarm() };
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
