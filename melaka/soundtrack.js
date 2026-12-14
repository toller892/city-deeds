// Use one player across matches, camera transitions, districts and spectator updates.
(() => {
  const music = new Audio(),
    help = document.createElement('button');
  music.id = 'soundtrack';
  music.preload = 'auto';
  music.loop = true;
  music.volume = 0.002;
  help.id = 'soundPrompt';
  help.className = 'ui';
  help.hidden = true;
  help.type = 'button';
  document.body.append(music, help);
  const fromServer =
    location.protocol === 'https:' ||
    (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && location.protocol === 'http:');
  const src = '/score/index.m3u8';
  let due = Infinity,
    stream,
    loaded = false,
    blocked = false,
    failed = false,
    attempt = 0;
  function status(value) {
    music.dataset.state = value;
    help.hidden = !['blocked', 'error'].includes(value) || CityAudio.muted;
    help.textContent = (value === 'error' ? '重试播放' : '点击播放') + ' · 河西走廊之梦';
    const btn = document.getElementById('audio');
    if (btn)
      btn.title = CityAudio.muted
        ? '开启声音'
        : value === 'playing'
          ? '静音 · 正在播放《河西走廊之梦》第一段高潮前奏 · 00:48 至曲终'
          : '静音 · 河西走廊之梦';
  }
  function fail() {
    failed = true;
    status('error');
  }
  function load() {
    if (loaded || CityAudio.muted || !fromServer) return;
    loaded = true;
    failed = false;
    status('loading');
    if (music.canPlayType('application/vnd.apple.mpegurl')) music.src = src;
    else if (window.Hls?.isSupported()) {
      stream = new Hls({
        maxBufferLength: 12,
        maxMaxBufferLength: 24,
        backBufferLength: 9,
        enableWorker: false,
        manifestLoadingMaxRetry: 1,
      });
      stream.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) fail();
      });
      stream.loadSource(src);
      stream.attachMedia(music);
    } else fail();
  }
  function begin() {
    if (!fromServer || CityAudio.muted || document.hidden || performance.now() < due || failed || !music.paused)
      return;
    load();
    if (failed) return;
    const n = ++attempt;
    music.play().catch((e) => {
      if (n !== attempt || CityAudio.muted || document.hidden || !music.paused) return;
      if (e.name === 'NotAllowedError') {
        blocked = true;
        status('blocked');
      } else if (e.name !== 'AbortError') fail();
    });
  }
  function pauseMusic() {
    ++attempt;
    music.pause();
    status(CityAudio.muted ? 'muted' : 'paused');
  }
  music.addEventListener('playing', () => {
    blocked = false;
    status('playing');
    if (music.currentTime < 1) mixDown();
    music.dataset.elapsed ??= Math.round(performance.now() - due + 2000);
  });
  function resume(e) {
    if (e.target.closest?.('#audio') || !blocked) return;
    begin();
  }
  addEventListener('pointerdown', resume, { capture: true });
  addEventListener('keydown', resume, { capture: true });
  help.onclick = () => {
    if (failed) {
      stream?.destroy();
      stream = null;
      loaded = false;
      failed = false;
      load();
    }
    begin();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseMusic();
    else begin();
  });
  CityAudio.onCue((e) => {
    if (e.cue === 'mute') {
      pauseMusic();
      stream?.stopLoad();
    }
    if (e.cue === 'unmute') {
      load();
      stream?.startLoad();
      begin();
    }
  });
  let target = 0.31,
    fade = 0;
  function mixDown() {
    const soft =
      document.getElementById('comicHost')?.classList.contains('has-comic') ||
      document.getElementById('arcade')?.open;
    target = soft ? 0.065 : 0.31;
    cancelAnimationFrame(fade);
    function change() {
      const progress = Math.min(1, music.currentTime);
      if (progress < 1) music.volume = Math.max(0.002, target * progress * progress * (3 - 2 * progress));
      else music.volume += 0.14 * (target - music.volume);
      if (!music.paused && (progress < 1 || Math.abs(target - music.volume) > 0.003))
        fade = requestAnimationFrame(change);
      else if (progress >= 1) music.volume = target;
    }
    change();
  }
  music.addEventListener('seeking', () => {
    if (music.currentTime < 0.1) mixDown();
  });
  const observer = new MutationObserver(mixDown);
  for (const el of [document.getElementById('comicHost'), document.getElementById('arcade')])
    if (el) observer.observe(el, { attributes: true, attributeFilter: ['open', 'class'] });
  function start() {
    if (!fromServer) {
      status('offline');
      return;
    }
    due = performance.now() + 2000;
    if (CityAudio.muted) status('muted');
    else load();
    function alarm() {
      if (performance.now() < due) setTimeout(alarm, Math.ceil(due - performance.now()));
      else begin();
    }
    setTimeout(alarm, 2000);
  }
  window.addEventListener('harbour-ready', start, { once: true });
})();
