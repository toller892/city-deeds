// Use one player across matches, camera transitions, districts and spectator updates.
(() => {
  const music = new Audio(),
    toggle = document.getElementById('music'),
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
  // The old sound setting covered both channels. Snapshot it once, before the
  // effects button can change it, so upgrading never surprises a muted player.
  const key = 'monsoon-music';
  function saveMusic() {
    try {
      localStorage.setItem(key, music.muted ? 'off' : 'on');
    } catch { /* Keep the current session usable without browser storage. */ }
  }
  music.muted = CityAudio.muted;
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) saveMusic();
    else music.muted = saved === 'off';
  } catch { /* Fall back to the original sound setting. */ }
  let due = Infinity,
    stream,
    loaded = false,
    blocked = false,
    failed = false,
    reconnectTimer,
    retries = 0,
    resumeAt = 0,
    attempt = 0;
  function status(value) {
    if (!fromServer) value = 'offline';
    else if (music.muted) value = 'muted';
    music.dataset.state = value;
    help.hidden = !['blocked', 'error'].includes(value);
    help.textContent = (value === 'error' ? '重试播放' : '点击播放') + ' · 河西走廊之梦';
    toggle.disabled = !fromServer;
    toggle.setAttribute('aria-pressed', fromServer && !music.muted);
    const label = { playing: '正在播放', blocked: '等待点击播放', error: '暂时无法播放', loading: '正在加载' };
    toggle.title = !fromServer ? '离线文件不含背景音乐，请通过游戏服务打开'
      : (music.muted ? '开启背景音乐' : '关闭背景音乐') + ' · ' + (label[value] || '') + '《河西走廊之梦》';
  }
  function fail() {
    if (failed) return;
    failed = true;
    ++attempt;
    if (music.currentTime > 0) resumeAt = music.currentTime;
    music.pause();
    status('error');
    if (!music.muted && !document.hidden && retries < 2)
      reconnectTimer = setTimeout(restart, [2000, 8000][retries++]);
  }
  music.addEventListener('error', () => {
    if (music.error && loaded && !stream) fail();
  });
  music.addEventListener('loadedmetadata', () => {
    if (!stream && resumeAt > 0 && resumeAt < music.duration) music.currentTime = resumeAt;
  });
  function load() {
    if (loaded || music.muted || !fromServer) return;
    loaded = true;
    failed = false;
    status('loading');
    if (music.canPlayType('application/vnd.apple.mpegurl')) music.src = src;
    else if (window.Hls?.isSupported()) {
      stream = new Hls({
        startPosition: resumeAt || -1,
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
    if (!fromServer || music.muted || document.hidden || performance.now() < due || failed || !music.paused)
      return;
    load();
    if (failed) return;
    const n = ++attempt;
    music.play().catch((e) => {
      if (n !== attempt || music.muted || document.hidden || !music.paused) return;
      if (e.name === 'NotAllowedError') {
        blocked = true;
        status('blocked');
      } else if (e.name !== 'AbortError') fail();
    });
  }
  function pauseMusic() {
    ++attempt;
    clearTimeout(reconnectTimer);
    music.pause();
    status('paused');
  }
  music.addEventListener('playing', () => {
    if (music.muted || document.hidden) return pauseMusic();
    blocked = false;
    failed = false;
    retries = 0;
    resumeAt = 0;
    clearTimeout(reconnectTimer);
    status('playing');
    mixDown();
    music.dataset.elapsed ??= Math.round(performance.now() - due + 2000);
  });
  function resume(e) {
    if (e.target.closest?.('.sound-switch, #soundPrompt') || !blocked) return;
    begin();
  }
  addEventListener('pointerdown', resume, { capture: true });
  addEventListener('keydown', resume, { capture: true });
  function restart() {
    clearTimeout(reconnectTimer);
    if (music.muted || document.hidden) return;
    if (failed) {
      stream?.destroy();
      stream = null;
      loaded = false;
      failed = false;
    }
    status('loading');
    if (loaded) stream?.startLoad();
    else load();
    begin();
  }
  help.onclick = () => {
    retries = 0;
    if (failed) restart();
    else begin();
  };
  toggle.onclick = () => {
    music.muted = !music.muted;
    saveMusic();
    if (music.muted) {
      blocked = false;
      pauseMusic();
      stream?.stopLoad();
    } else {
      retries = 0;
      restart();
    }
    tip(music.muted ? '背景音乐已关闭' : '背景音乐已开启');
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseMusic();
    else if (failed) restart();
    else begin();
  });
  window.addEventListener('online', () => {
    if (failed) restart();
  });
  // Only duck the score when the comic or arcade sounds are actually enabled.
  CityAudio.onCue((e) => {
    if (e.cue === 'mute' || e.cue === 'unmute') mixDown();
  });
  let target = 0.31,
    fade = 0;
  function mixDown() {
    const soft =
      document.getElementById('comicHost')?.classList.contains('has-comic') ||
      document.getElementById('arcade')?.open;
    target = soft && !CityAudio.muted ? 0.065 : 0.31;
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
    if (music.muted) status('muted');
    else load();
    function alarm() {
      if (performance.now() < due) setTimeout(alarm, Math.ceil(due - performance.now()));
      else begin();
    }
    setTimeout(alarm, 2000);
  }
  window.addEventListener('harbour-ready', start, { once: true });
})();
