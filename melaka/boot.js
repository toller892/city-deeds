function setSpeed(v) {
  battle.speed = v;
  CityAudio.setSpeed(v);
  refresh();
}
function toggleCameras() {
  $('cameraPanel').hidden = !$('cameraPanel').hidden;
  $('views').setAttribute('aria-expanded', !$('cameraPanel').hidden);
}
function audioButton() {
  const muted = CityAudio.muted;
  $('audio').title = muted ? '开启游戏音效' : '关闭游戏音效';
  $('audio').setAttribute('aria-pressed', !muted);
}
for (const name of modes)
  $(name).onclick = () => {
    choose(name);
    toggleCameras();
  };
$('play').onclick = togglePlay;
$('step').onclick = oneHand;
$('speed').onclick = () => {
  setSpeed(battle.speed === 8 ? 1 : battle.speed * 2);
  tip(battle.speed >= 4 ? '快速结算，跳过漫画演出' : '完整漫画演出');
};
$('motion').onclick = () => {
  if (battle.running || battle.busy || battle.room) {
    stopPlay();
    tip(battle.room ? '房间由服务器推进' : '本手结束后暂停');
    return;
  }
  pause();
};
$('theme').onclick = lights;
$('full').onclick = fullscreen;
$('show').onclick = $('clean').onclick = hide;
$('views').onclick = toggleCameras;
$('new').onclick = $('setup').onclick = formMatch;
$('replay').onclick = startRecording;
$('lobby').onclick = () => lobbyList();
$('dismiss').onclick = () => $('sheet').close();
$('ledger').onclick = () => ledger();
$('journal').onclick = () => journal();
if ($('thoughtBubble')) {
  const openThought = () => focusThoughtPanel(battle.bubble?.decisionId || null);
  $('thoughtBubble').onclick = openThought;
  $('thoughtBubble').onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openThought();
    }
  };
}
if ($('thoughtToggle'))
  $('thoughtToggle').onclick = () => {
    battle.thoughtCollapsed = false;
    renderThoughtPanel(true);
    pausedDirty = true;
  };
if ($('thoughtClose'))
  $('thoughtClose').onclick = () => {
    battle.thoughtCollapsed = true;
    renderThoughtPanel(true);
    pausedDirty = true;
  };
if ($('thoughtPanel'))
  $('thoughtPanel').onclick = (e) => {
    const tf = e.target.closest('[data-tf]')?.dataset.tf;
    if (tf) {
      battle.thoughtFilter = tf;
      renderThoughtPanel(true);
    }
  };
$('roster').onclick = (e) => {
  const pin = e.target.closest('[data-track]');
  if (pin) return setTracked(pin.dataset.track, { toggle: true });
  const b = e.target.closest('[data-i]');
  if (b) inspectPlayer(+b.dataset.i);
};
$('trackBar').onclick = (e) => {
  const act = e.target.closest('[data-track-act]')?.dataset.trackAct;
  if (act === 'lock') locateTracked(true);
  else if (act === 'follow') {
    if (mode === 'follow') choose('wide');
    else {
      locateTracked(true);
      choose('follow');
    }
  } else if (act === 'clear') setTracked(null);
};
$('audio').onclick = () => {
  CityAudio.setMuted(!CityAudio.muted);
  audioButton();
  tip(CityAudio.muted ? '游戏音效已关闭' : '游戏音效已开启');
  if (!CityAudio.muted) CityAudio.cue('coins');
};
window.addEventListener('pointerdown', () => CityAudio.unlock(), { once: true });
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || $('sheet').open || $('arcade').open) return;
  const k = e.key.toLowerCase();
  if (k === ' ' && e.target.closest?.('.sound-switch, #soundPrompt')) return;
  CityAudio.unlock();
  if (skipScene) {
    if (k === 'escape') skipScene();
    return;
  }
  if ('123456'.includes(k)) choose(modes[Number(k) - 1]);
  const fn = {
    ' ': togglePlay,
    l: lights,
    n: () => {
      if (!$('step').disabled) oneHand();
    },
    f: fullscreen,
    h: hide,
    r: () => choose('wide'),
    escape: () => {
      if (hidden) hide();
      else if (!$('cameraPanel').hidden) toggleCameras();
      else choose('wide');
    },
  }[k];
  if (fn) {
    e.preventDefault();
    fn();
  }
});
if (voyage) installAtlas();
audioButton();
$('motion').title = '暂停环境动画';
const initialParams = roomService ? new URLSearchParams(location.search) : null;
const requestedRoom = initialParams?.get('room')?.trim() || null;
const requestedTrack = initialParams?.get('track')?.trim() || null;
newMatch('auto', 3, 842, { preserveUrl: Boolean(requestedRoom) });
resize();
renderer.shadowMap.needsUpdate = true;
themeValue(0);
update(0.01);
document.body.dataset.ready = 'yes';
document.body.classList.add('loaded');
requestAnimationFrame((t) => {
  last = t;
  requestAnimationFrame(loop);
});
if (requestedRoom) openWatchLink(requestedRoom, requestedTrack);
$('atlas').onclick = () => {
  stopPlay();
  const target = localWeb
    ? location.protocol + '//' + location.hostname + ':' + (Number(location.port) + 1) + '/'
    : './季风商路-原版全图.html';
  window.open(target, '_blank', 'noopener');
};
if (voyage) bindAtlas();
window.dispatchEvent(new Event('harbour-ready'));
