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
  icons.muted = '<path d="M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6"/>';
  icons.sound = '<path d="M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q6 7 0 14"/>';
  icon('audio', muted ? 'muted' : 'sound');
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
$('roster').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) inspectPlayer(+b.dataset.i);
};
$('audio').onclick = () => {
  CityAudio.setMuted(!CityAudio.muted);
  audioButton();
  if (!CityAudio.muted) CityAudio.cue('coins');
};
window.addEventListener('pointerdown', () => CityAudio.unlock(), { once: true });
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || $('sheet').open || $('arcade').open) return;
  const k = e.key.toLowerCase();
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
const requestedRoom = roomService ? new URLSearchParams(location.search).get('room') : null;
newMatch();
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
if (requestedRoom) getSnapshot(requestedRoom).then(watch).catch(roomError);
$('atlas').onclick = () => {
  stopPlay();
  const target = localWeb
    ? location.protocol + '//' + location.hostname + ':' + (Number(location.port) + 1) + '/'
    : './季风商路-原版全图.html';
  window.open(target, '_blank', 'noopener');
};
if (voyage) bindAtlas();
window.dispatchEvent(new Event('harbour-ready'));
