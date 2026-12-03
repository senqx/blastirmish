import { signalBars } from './link-quality.mjs';
import { installScrollCues } from './scroll-cues.mjs';
import { paintScene } from './depth.mjs';
import { RemoteArena } from './network.mjs';
import { doorDirection, templeDoor } from './temple.mjs';
import { fallingWall, wallImpact, WALL_IMPACT_SECONDS } from './classic.mjs';
import { blastWorm, giantWormBite, plasmaBomb, wormGone } from './dunes.mjs';
import { poisonPool } from './temple.mjs';
import { ARENAS, installLobby } from './lobby.mjs';
import { createAudio } from './audio.mjs';
import { installSandbox } from './sandbox.mjs';
import {
  arenaSurface,
  arenaScenery,
  drawMechanisms,
  themedHazard,
  themedBlock,
  drawAvalanche,
  drawIceberg,
  sacredTree,
  iceShell,
  freezingFrost,
  arenaIcon,
  labCore,
  orbitTile,
  electricTrail,
  chemicalBomb,
  shakingLabTile,
  chemicalSmoke,
  portalBlock,
} from './themes.mjs';
import { Arena, HEIGHT, key, RULES, WIDTH } from './engine/bridge.mjs';
import {
  bomb,
  brokenCrate,
  coolingStone,
  TRAIL_SECONDS,
  explorer,
  fallingStone,
  flame,
  floatingPickaxe,
  floorCrack,
  iceFracture,
  floorTile,
  lavaHoles,
  lavaSplash,
  lavaSurface,
  mineBlock,
  mineCrate,
  skiMarker,
} from './visuals.mjs';

const canvas = document.querySelector('#board'),
  ctx = canvas.getContext('2d', { alpha: false }),
  colors = ['#5dd9c0', '#f4b565', '#b497f5', '#ee879f'],
  names = ['You', 'Bot 1', 'Bot 2', 'Bot 3'];
const layoutNames = {
  big: 'Big',
  small: 'Small',
};
let game = null,
  running = false,
  paused = false,
  shownResult = false,
  last = 0,
  accumulator = 0;
let visualTime = 0,
  revealAt = 0,
  hazardAt = -Infinity,
  celebrationAt = -Infinity;
// Dunes: giant-worm bites { cells, at } and blast worms kept until they dive
// (the engine forgets a worm as soon as its head has crossed its tiles).
// Explosion trails start this long before the flames die out.
const TRAIL_LEAD = 0.6;
// A Lab portal trip: out through one edge portal, in through the paired one.
const PORTAL_TRIP = 0.3;
const portalTrip = (from, to, t) => {
  const outward = to < from ? 1 : -1;
  return t < 0.5 ? from + outward * 1.2 * t : to - outward * 1.2 * (1 - t);
};
const bombTrips = new Map();
const bites = [],
  blastWorms = new Map();
const eliminations = new Map(),
  crateBreaks = new Map(),
  wallImpacts = new Map(),
  fireBirths = new Map(),
  floorFalls = new Map(),
  floodBirths = new Map();
const poses = new Map(),
  bombBirths = new Map(),
  cooling = new Map(),
  floatingTools = new Map();
let animationDelta = 0;
const held = new Set();
let touchDirection = null;
const elements = new Map();
const el = id => {
  if (!elements.has(id)) elements.set(id, document.getElementById(id));
  return elements.get(id);
};
const setText = (id, text) => {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
};
const STEP = RULES.step,
  TILE = 60,
  PAD = TILE;
const VIEW_WIDTH = (WIDTH + 2) * TILE,
  VIEW_HEIGHT = (HEIGHT + 2) * TILE;
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduceMotion = () => motionPreference.matches || el('reduceMotion').checked;
const terrain = document.createElement('canvas');
terrain.width = VIEW_WIDTH;
terrain.height = VIEW_HEIGHT;
const floorContext = terrain.getContext('2d');
const BLOCK_TOP = 18,
  BLOCK_HEIGHT = TILE + 36;

// The view is sized from the arena's own tiles (not the decorated frame), so the
// play area is as large as the screen allows. Phones in landscape play full
// screen: the arena fills the height and the HUD moves into the side columns.
const fullScreenPlay = window.matchMedia('(orientation: landscape) and (max-height: 600px)');
const ARENA_MARGIN = 0.3; // tiles of scenery kept around the arena
let arenaBox = null;
function measureArena() {
  let left = WIDTH,
    top = HEIGHT,
    right = 0,
    bottom = 0;
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++)
      if (game.tile(x, y) !== 'void') {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  arenaBox = { left, top, width: right - left, height: bottom - top };
}
function fitArena() {
  document.body.classList.toggle('full-screen-play', fullScreenPlay.matches);
  const view = canvas.parentElement,
    stage = view.parentElement.getBoundingClientRect();
  if (!game || !arenaBox || !stage.width) return;
  const column = Math.max(110, Math.min(150, stage.width * 0.165)),
    sides = fullScreenPlay.matches ? 2 * column : 0,
    // Only the upper half of the sprite cache is above the first tile. The
    // other half is below its row; treating both as headroom shifted play down.
    rise = BLOCK_TOP / TILE,
    verticalMargin = fullScreenPlay.matches ? 0.08 : ARENA_MARGIN,
    tile = Math.min(
      (stage.width - sides) / (arenaBox.width + 2 * ARENA_MARGIN),
      stage.height / (arenaBox.height + rise + 2 * verticalMargin),
    );
  // Canvas tile units: the PAD ring adds one tile before grid column/row 0.
  const centreX = (PAD / TILE + arenaBox.left + arenaBox.width / 2) * tile,
    centreY = (PAD / TILE + arenaBox.top + (arenaBox.height - rise) / 2) * tile;
  Object.assign(view.style, {
    width: `${(VIEW_WIDTH / TILE) * tile}px`,
    height: `${(VIEW_HEIGHT / TILE) * tile}px`,
    left: `${stage.width / 2 - centreX}px`,
    top: `${stage.height / 2 - centreY}px`,
  });
  // The HUD columns are placed relative to the arena's left and right edges.
  const side = Math.max(column, (stage.width - arenaBox.width * tile) / 2);
  document.body.style.setProperty('--side', `${side}px`);
}
// The drag pad stops below the score list with the same gap it keeps from
// the bottom edge (the list's height depends on the number of players).
function trackScoreList() {
  document.body.style.setProperty(
    '--players-bottom',
    `${el('players').getBoundingClientRect().bottom}px`,
  );
}
window.addEventListener('resize', fitArena);
window.addEventListener('resize', trackScoreList);
fullScreenPlay.addEventListener('change', fitArena);
const blockRows = Array.from({ length: HEIGHT }, () => {
  const row = document.createElement('canvas');
  row.width = VIEW_WIDTH;
  row.height = BLOCK_HEIGHT;
  return { canvas: row, context: row.getContext('2d') };
});
floorContext.translate(PAD, PAD);
let terrainArena = null,
  terrainRevision = -1,
  playersSignature = '';
let voteState = null,
  localVoteEnd = 0,
  humanId = 0,
  remoteClient = null,
  localPause = false,
  startsAt = 0,
  advanceAt = 0,
  wakeLock = null;
// Seconds of "3, 2, 1" before each round, and of results before the next one.
const ROUND_INTRO = 3,
  ROUND_BREAK = 3;
const newMatch = config => new Arena(config.layout, config.skill, config);
const isLeader = () => !remoteClient || remoteClient.seat === remoteClient.leader;
const escapeText = value =>
  String(value).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const winnerName = id =>
  game.teamMode ? `Team ${game.players[id].team === 0 ? 'Mint' : 'Amber'}` : names[id];

// Keep the phone screen on during matches; browsers release it when hidden.
async function keepAwake(on) {
  try {
    if (!on) {
      await wakeLock?.release();
      wakeLock = null;
    } else if (!wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {
    wakeLock = null;
  }
}
function leaveMatch() {
  audio.music('menu');
  voteState = null;
  localVoteEnd = 0;
  sandbox.show(false);
  running = false;
  game = null;
  paused = false;
  revealAt = advanceAt = 0;
  held.clear();
  releaseDpad();
  keepAwake(false);
  document.body.classList.add('in-menu');
  canvas.parentElement.style.transform = '';
  el('overlay').hidden = false;
  el('pauseMenu').hidden = true;
  el('countdown').hidden = true;
}
function showMainMenu() {
  leaveMatch();
  lobby.leave();
  remoteClient = null;
  humanId = 0;
  lobby.home();
  document.body.removeAttribute('data-theme');
}
// Arena tile under a pointer, or null outside the arena.
function tileAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((((clientX - r.left) * canvas.width) / r.width - PAD) / TILE),
    y = Math.floor((((clientY - r.top) * canvas.height) / r.height - PAD) / TILE);
  return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT ? [x, y] : null;
}
const sandbox = installSandbox({ getGame: () => game, humanId: () => humanId, tileAt });
const lobby = installLobby({
  onHome: showMainMenu,
  onName: name => {
    names[0] = name;
    playersSignature = '';
  },
  onLaunch: config => {
    config.names.forEach((name, i) => (names[i] = name || `Bot ${i}`));
    humanId = 0;
    remoteClient = null;

    game = newMatch(config);
    start();
  },
  onRemote: (room, client) => {
    humanId = client.seat;
    remoteClient = client;
    if (room.rematch) {
      const deadline = performance.now() + room.rematch.left * 1000;
      // The host rounds up to seconds. Repeated snapshots must not extend the vote.
      localVoteEnd = voteState ? Math.min(localVoteEnd, deadline) : deadline;
    } else localVoteEnd = 0;
    voteState = room.rematch;
    room.slots.forEach((slot, i) => {
      if (slot) names[i] = slot.name || `Bot ${i}`;
    });
    if (!(game instanceof RemoteArena) || game.round !== room.state.round) {
      game = new RemoteArena(room.state, client);
      start();
    } else game.pending = room.state;
    // The LAN host holds the countdown and starts the next round; mirror its timers.
    startsAt =
      room.countdown > 0
        ? visualTime + room.countdown
        : Math.min(startsAt, visualTime - room.state.time);
    advanceAt = room.nextRoundIn > 0 ? visualTime + room.nextRoundIn : 0;
    paused = room.paused || localPause;
  },
  onWaiting: leaveMatch,
  onDisconnect: message => {
    showMainMenu();
    setText('resultText', message);
  },
});
el('mainMenu').onclick = showMainMenu;
el('rankAgain').onclick = () => {
  leaveMatch();
  remoteClient = null;
  humanId = 0;
  lobby.rankedAgain();
};
el('confirmLeave').onclick = showMainMenu;

const PAUSE_TITLES = {
  settingsPanel: 'Settings',
  helpPanel: 'How to play',
  leavePanel: 'Leave match?',
};
function pausePage(page = '') {
  el('leavePanel').querySelector('p').textContent = remoteClient?.ranked
    ? game?.teamMode
      ? 'Leave your teammate? Confirming forfeits your place and costs 16 extra rating. A connection drop keeps your seat.'
      : 'Confirming counts as a loss. There is no extra rating penalty. A connection drop keeps your seat.'
    : 'Leave this match? Your current match progress will be lost.';
  el('pauseMenu').querySelector('.menu-card').scrollTop = 0; // every page opens at its top
  el('pauseActions').hidden = !!page;
  for (const id of Object.keys(PAUSE_TITLES)) el(id).hidden = id !== page;
  el('pauseBack').hidden = !page;
  setText('pauseTitle', PAUSE_TITLES[page] ?? 'Paused');
}
el('settings').onclick = () => pausePage('settingsPanel');
el('howToPlay').onclick = () => pausePage('helpPanel');
el('leaveMatch').onclick = () => pausePage('leavePanel');
el('pauseBack').onclick = () => pausePage();

// Each preference is one checkbox class, shown in both the main-menu and pause
// settings, and remembered on this device.
function preference(selector, storageKey, fallback, apply) {
  const toggles = document.querySelectorAll(selector);
  const set = value => {
    toggles.forEach(toggle => (toggle.checked = value));
    apply(value);
  };
  let stored = null;
  try {
    stored = localStorage.getItem(storageKey);
  } catch {}
  set(stored === null ? fallback : stored === 'true');
  toggles.forEach(
    toggle =>
      (toggle.onchange = () => {
        set(toggle.checked);
        try {
          localStorage.setItem(storageKey, toggle.checked);
        } catch {}
      }),
  );
}
preference('.reduce-motion', 'blastirmish.reduceMotion', false, value =>
  document.body.classList.toggle('gentle-motion', value),
);
// Short vibration ticks for explosions and the hazard start (phones only).
let haptics = true,
  lastTick = -Infinity;
preference('.haptics', 'blastirmish.haptics', true, value => (haptics = value));
const movementChoices = [...document.querySelectorAll('.movement-choice')];
function setMovement(value) {
  const mode = ['drag', 'joystick'].includes(value) ? value : 'arrows';
  document.body.dataset.movement = mode;
  el('dpad').setAttribute(
    'aria-label',
    mode === 'joystick' ? 'Movement joystick' : 'Movement arrows',
  );
  for (const choice of movementChoices) choice.value = mode;
}
let savedMovement;
try {
  savedMovement =
    localStorage.getItem('blastirmish.movement') ??
    (localStorage.getItem('blastirmish.dragControls') === 'true' ? 'drag' : 'arrows');
} catch {}
setMovement(savedMovement);
for (const choice of movementChoices)
  choice.onchange = () => {
    releaseDpad();
    setMovement(choice.value);
    try {
      localStorage.setItem('blastirmish.movement', choice.value);
    } catch {}
  };
// Sound: two volume sliders (music, effects), each shown in both settings pages.
const audio = createAudio();
const volumes = { music: 50, sound: 80 };
for (const kind of ['music', 'sound']) {
  const sliders = document.querySelectorAll(`.${kind}-volume`),
    storageKey = `blastirmish.${kind}Volume`;
  const set = value => {
    volumes[kind] = value;
    sliders.forEach(slider => (slider.value = value));
    audio.setVolumes(volumes.sound, volumes.music);
  };
  let stored = null;
  try {
    stored = localStorage.getItem(storageKey);
  } catch {}
  set(stored === null || isNaN(stored) ? volumes[kind] : Number(stored));
  sliders.forEach(slider => {
    slider.oninput = () => set(Number(slider.value));
    slider.onchange = () => {
      try {
        localStorage.setItem(storageKey, slider.value);
      } catch {}
      if (kind === 'sound') audio.ui();
    };
  });
}
// Menu buttons click; game controls have their own sounds.
document.addEventListener(
  'click',
  e => {
    const button = e.target.closest('button, input[type=checkbox]');
    if (!button || button.disabled || button.closest('.controls')) return;
    audio.ui(
      button.id.endsWith('Back') || button.id === 'flowBack'
        ? 'back'
        : button.classList.contains('primary')
          ? 'confirm'
          : 'click',
    );
  },
  true,
);
const panOf = x => Math.max(-1, Math.min(1, (x / (WIDTH - 1)) * 2 - 1)) * 0.7;
let lastCount = null,
  ducked = false;

function tick(pattern) {
  if (!haptics || !navigator.vibrate || visualTime - lastTick < 0.08) return;
  lastTick = visualTime;
  navigator.vibrate(pattern);
}

function start() {
  lastAudibleBomb = 0;
  pausePage();
  document.body.classList.remove('round-break');
  document.body.dataset.theme = game.arena;
  document.querySelector('.brand small').textContent = ARENAS.find(
    a => a.id === game.arena,
  ).name.toUpperCase();
  arenaScenery(game.arena, canvas.parentElement);
  playersSignature = '';
  document.body.classList.remove('in-menu');
  for (const effects of [
    poses,
    bombBirths,
    cooling,
    floatingTools,
    eliminations,
    crateBreaks,
    wallImpacts,
    fireBirths,
    floorFalls,
    floodBirths,
  ])
    effects.clear();
  bites.length = 0;
  blastWorms.clear();
  revealAt = advanceAt = 0;
  hazardAt = celebrationAt = -Infinity;
  startsAt = visualTime + (game.sandbox ? -1 : ROUND_INTRO);
  lastCount = null;
  audio.music(game.arena);
  sandbox.show(!!game.sandbox);
  running = true;
  paused = localPause = shownResult = false;
  held.clear();
  releaseDpad();
  accumulator = 0;
  el('overlay').hidden = true;
  keepAwake(true);
  holdBackButton();
  measureArena();
  fitArena();
  canvas.focus();
}
const inPlay = () => running && !paused && visualTime >= startsAt;

function showResult(result) {
  shownResult = true;
  const champion = result.matchOver ? result.matchWinner : result.winner,
    ours = id =>
      game.teamMode ? game.players[id].team === game.players[humanId].team : id === humanId;
  audio.result(champion === null ? 'draw' : ours(champion) ? 'win' : 'lose', result.matchOver);
  running = false;
  lobby.showResult();
  setText('flowEyebrow', result.matchOver ? 'MATCH OVER' : `ROUND ${game.round} OF 7`);
  const stage = result.matchOver ? 'match' : 'round';
  if (champion === null) setText('resultTitle', result.matchOver ? 'Match drawn' : 'Round drawn');
  else {
    const name = document.createElement('span');
    name.textContent = winnerName(champion);
    name.style.color = game.teamMode
      ? [colors[0], colors[1]][game.players[champion].team]
      : colors[champion];
    el('resultTitle').replaceChildren(name, ` wins the ${stage}`);
  }
  if (result.matchOver) {
    if (!remoteClient) localVoteEnd = performance.now() + 22000;
    setText('resultText', '');
    el('rematch').disabled = false;
  } else {
    const winner = result.winner;
    setText(
      'resultText',
      winner === null
        ? 'The last players fell within a second of each other. No point awarded.'
        : 'First to three round wins takes the match.',
    );
  }
  // A match ends with a vote; individual rounds still advance automatically.
  // Between rounds the card only names the winner and announces the next
  // round; leaving is in the pause menu, so it is not offered here.
  document.body.classList.toggle('round-break', !result.matchOver);
  el('rematch').hidden = !result.matchOver || !!remoteClient?.ranked;
  el('rematchNotice').hidden = el('rematch').hidden;
  el('matchStandings').hidden = !result.matchOver;
  if (result.matchOver) {
    const podium = game.players
      .filter(p => p.active || remoteClient?.ranked)
      .sort((a, b) => game.scores[b.id] - game.scores[a.id]);
    el('matchStandings').replaceChildren(
      ...podium.map(p => {
        const card = document.createElement('div'),
          label = document.createElement('strong'),
          stats = document.createElement('small');
        const winner =
          result.matchWinner !== null &&
          (game.teamMode
            ? p.team === game.players[result.matchWinner].team
            : p.id === result.matchWinner);
        label.textContent = names[p.id];
        label.style.color = colors[p.id];
        const icon = document.createElement('canvas');
        icon.width = icon.height = 72;
        const brush = icon.getContext('2d');
        brush.scale(2, 2);
        explorer(
          brush,
          18,
          18,
          p.id,
          colors[p.id],
          0,
          { faceX: 0, faceY: 1, happy: winner },
          false,
          game.arena,
        );
        if (winner) card.className = 'match-winner';
        stats.textContent =
          game.scores[p.id] +
          ' round wins' +
          (remoteClient?.ranked ? ' · ' + remoteClient.kills[p.id] + ' KOs' : '') +
          (remoteClient?.departed?.includes(p.id) ? ' · left' : '');
        card.append(icon, label, stats);
        return card;
      }),
    );
    if (remoteClient?.ranked) {
      const delta = remoteClient.delta;
      setText(
        'resultText',
        delta == null
          ? 'Recording result…'
          : 'Rating ' + (delta >= 0 ? '+' : '') + delta + ' · ' + game.round + ' rounds',
      );
    }
  }
  el('rankAgain').hidden = !result.matchOver || !remoteClient?.ranked;
  el('mainMenu').hidden = !result.matchOver;
  el('nextRound').hidden = result.matchOver;
  setText('nextRound', `Round ${game.round + 1} is coming up`);
  celebrationAt = result.winner === null ? -Infinity : visualTime;
  revealAt = visualTime + (result.matchOver ? 1.8 : result.winner === null ? 0.4 : 1.35);
  advanceAt = !result.matchOver && !remoteClient ? visualTime + ROUND_BREAK : 0;
}
function nextRound() {
  advanceAt = 0;
  game.resetRound();
  start();
}
function renderRematch() {
  if (remoteClient?.ranked || !shownResult || !game?.result?.matchOver) return;
  const left = localVoteEnd ? Math.ceil((localVoteEnd - performance.now()) / 1000) : null;
  // A host that has exited cannot notify a guest whose Wi-Fi was off.
  // Allow the final lobby transition to arrive before expiring the guest locally.
  if (left !== null && left <= (remoteClient ? -3 : 0)) return showMainMenu();
  const yes = voteState?.yes || [];
  const agreed = yes.includes(humanId);
  const expired = left !== null && left <= 0;
  setText(
    'rematch',
    expired
      ? 'Voting closed'
      : agreed
        ? 'Rematch requested'
        : yes.length
          ? 'Accept rematch'
          : 'Rematch',
  );
  el('rematch').disabled = agreed || expired;
  const votes = yes.map(id => (id === humanId ? 'You' : names[id]));
  const status = votes.length
    ? votes.join(', ') + (votes.length === 1 && !agreed ? ' wants' : ' want') + ' a rematch'
    : 'Rematch returns to the lobby';
  setText('rematchStatus', status);
  setText('rematchClock', left == null ? '' : 'Time left: ' + Math.max(0, left) + 's');
}
el('rematch').onclick = () => {
  if (remoteClient) {
    const client = remoteClient;
    return client.request('rematch').catch(e => {
      if (remoteClient === client) setText('resultText', e.message);
    });
  }
  if (performance.now() >= localVoteEnd) return showMainMenu();
  leaveMatch();
  lobby.returnToLobby();
};

function setPaused(value) {
  if (!running) return;
  paused = value;
  pausePage();
  held.clear();
  releaseDpad();
  if (remoteClient) {
    // Guests pause their own controls; the leader pauses the whole room.
    localPause = value;
    remoteClient.input(0, 0);
    if (isLeader())
      remoteClient.request('pause', { paused: value }).catch(e => setText('pauseTitle', e.message));
  } else if (!value) canvas.focus();
}
el('pause').onclick = () => setPaused(!paused);
el('resume').onclick = () => setPaused(false);
function placeBomb() {
  if (inPlay()) game.place(humanId);
}
// Pointer down (not click) so the bomb works while another finger holds the
// arrow pad: a second touch never produces a click on mobile browsers.
el('touchBomb').onpointerdown = e => {
  e.preventDefault();
  placeBomb();
};
el('touchBomb').onclick = e => e.detail === 0 && placeBomb(); // keyboard activation
// Long presses select text or open menus (with a haptic tick); text fields keep them.
document.addEventListener('contextmenu', e => {
  if (!e.target.closest('input, textarea')) e.preventDefault();
});

// Escape, P and the Android back button step back: pause in a match, then
// through menu pages. Results ignore back so a round is not skipped by mistake.
function goBack() {
  if (running) {
    if (paused && el('pauseActions').hidden) pausePage();
    else setPaused(!paused);
  } else if (document.body.dataset.menuPage !== 'result') lobby.back();
}
// Populate the scenery once; the compositor moves it only while the menu is visible.
const props = ['bomb', 'bomb', 'flask', 'crate', 'gem', 'gem'];
for (const [i, [x, y]] of [
  [5, 15],
  [17, 69],
  [46, 6],
  [76, 72],
  [88, 17],
  [47, 84],
].entries()) {
  const [kind] = props.splice(Math.floor(Math.random() * props.length), 1);
  const prop = document.createElement('span');
  prop.className = 'drifting-prop';
  prop.style.cssText = `left:${x + Math.random() * 4}%;top:${y}%;--period:${9 + i}s;--phase:-${Math.random() * 19}s;--fuse:${9 + i * 1.3}s`;
  prop.innerHTML = `<svg viewBox="0 0 64 64" class="${kind === 'bomb' ? 'bomb-art' : ''}"><use href="#drift-${kind}"/></svg>${kind === 'bomb' ? '<i class="blast-puff"></i>' : ''}`;
  document.querySelector('.menu-backdrop').append(prop);
}
installScrollCues();
if (window.Capacitor?.isNativePlatform?.()) document.body.classList.add('touch-ui');
for (const id of ['overlay', 'pauseMenu'])
  el(id).addEventListener('click', e => {
    if (e.target === e.currentTarget) goBack();
  });
const holdBackButton = () => {
  if ((running || !lobby.atHome) && !history.state?.blastirmish)
    history.pushState({ blastirmish: true }, '');
};
document.addEventListener('click', holdBackButton);
window.addEventListener('popstate', () => {
  goBack();
  holdBackButton();
});

window.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'Escape' || (e.key.toLowerCase() === 'p' && running)) {
    if (!e.repeat) goBack();
    return;
  }
  if (!running || paused || (e.key === ' ' && e.target.closest?.('button'))) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  held.add(e.key.toLowerCase());
  if (!e.repeat) sendLanDirection();
  if (e.key === ' ' && !e.repeat) placeBomb();
});
window.addEventListener('keyup', e => {
  if (held.delete(e.key.toLowerCase())) sendLanDirection();
});
// Phones often hide the page without a window blur, so handle both signals.
function suspendInput() {
  held.clear();
  releaseDpad();
  if (remoteClient) remoteClient.input(0, 0);
  else if (running) paused = true;
}
window.addEventListener('blur', suspendInput);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendInput();
  else if (running) keepAwake(true);
});
// Arrow pad: the cross is one touch area, so the thumb can slide between
// arrows. Movement has one speed, so only the direction matters.
const dpad = el('dpad'),
  arrows = [...dpad.querySelectorAll('.dpad-arrow')];
let dpadPointer = null;
function pressArrow(arrow) {
  arrows.forEach(a => a.classList.toggle('pressed', a === arrow));
  touchDirection = arrow ? arrow.dataset.direction.split(',').map(Number) : null;
  sendLanDirection();
}
function releaseDpad() {
  dpadPointer = null;
  dpad.style.removeProperty('--stick-x');
  dpad.style.removeProperty('--stick-y');
  pressArrow(null);
  releaseDrag();
}
function steerDpad(e) {
  const r = dpad.getBoundingClientRect(),
    dx = e.clientX - r.left - r.width / 2,
    dy = e.clientY - r.top - r.height / 2;
  if (document.body.dataset.movement === 'joystick') {
    const scale = Math.min(1, (r.width * 0.28) / (Math.hypot(dx, dy) || 1));
    dpad.style.setProperty('--stick-x', dx * scale + 'px');
    dpad.style.setProperty('--stick-y', dy * scale + 'px');
  }
  // A small dead zone in the centre stops movement without lifting the thumb.
  if (Math.hypot(dx, dy) < r.width * 0.12) return pressArrow(null);
  const direction = Math.abs(dx) > Math.abs(dy) ? `${Math.sign(dx)},0` : `0,${Math.sign(dy)}`;
  pressArrow(arrows.find(a => a.dataset.direction === direction));
}
dpad.onpointerdown = e => {
  if (dpadPointer !== null || !running || paused) return;
  dpadPointer = e.pointerId;
  dpad.setPointerCapture(e.pointerId);
  steerDpad(e);
  e.preventDefault();
};
dpad.onpointermove = e => {
  if (e.pointerId === dpadPointer) steerDpad(e);
};
dpad.onpointerup =
  dpad.onpointercancel =
  dpad.onlostpointercapture =
    e => {
      if (e.pointerId === dpadPointer) releaseDpad();
    };
// Drag to move: the thumb's landing point is the centre; sliding away from it
// picks the direction. A far slide drags the centre along, so reversing stays quick.
const dragPad = el('dragPad'),
  dragOrigin = dragPad.querySelector('.drag-origin'),
  dragKnob = dragPad.querySelector('.drag-knob');
const DRAG_DEAD_ZONE = 10,
  DRAG_REACH = 48;
let dragPointer = null,
  dragCentre = null;
function releaseDrag() {
  dragPointer = dragCentre = null;
  dragPad.classList.remove('active');
  if (dpadPointer === null) touchDirection = null;
  sendLanDirection();
}
function steerDrag(e) {
  let dx = e.clientX - dragCentre.x,
    dy = e.clientY - dragCentre.y;
  const distance = Math.hypot(dx, dy);
  if (distance > DRAG_REACH) {
    dragCentre.x += (dx / distance) * (distance - DRAG_REACH);
    dragCentre.y += (dy / distance) * (distance - DRAG_REACH);
    dx = e.clientX - dragCentre.x;
    dy = e.clientY - dragCentre.y;
  }
  const r = dragPad.getBoundingClientRect();
  dragOrigin.style.transform = `translate(${dragCentre.x - r.left}px,${dragCentre.y - r.top}px)`;
  dragKnob.style.transform = `translate(${dx}px,${dy}px)`;
  touchDirection =
    Math.hypot(dx, dy) < DRAG_DEAD_ZONE
      ? null
      : Math.abs(dx) > Math.abs(dy)
        ? [Math.sign(dx), 0]
        : [0, Math.sign(dy)];
  sendLanDirection();
}
dragPad.onpointerdown = e => {
  if (dragPointer !== null || !running || paused) return;
  dragPointer = e.pointerId;
  dragPad.setPointerCapture(e.pointerId);
  dragCentre = { x: e.clientX, y: e.clientY };
  dragPad.classList.add('active');
  steerDrag(e);
  e.preventDefault();
};
dragPad.onpointermove = e => {
  if (e.pointerId === dragPointer) steerDrag(e);
};
dragPad.onpointerup =
  dragPad.onpointercancel =
  dragPad.onlostpointercapture =
    e => {
      if (e.pointerId === dragPointer) releaseDrag();
    };
let lastAudibleBomb = 0;
function currentDirection() {
  const axis = (positive, negative) =>
    Number(positive.some(k => held.has(k))) - Number(negative.some(k => held.has(k)));
  return (
    touchDirection ?? [
      axis(['d', 'arrowright'], ['a', 'arrowleft']),
      axis(['s', 'arrowdown'], ['w', 'arrowup']),
    ]
  );
}
function sendLanDirection() {
  if (remoteClient && inPlay()) game.move(humanId, ...currentDirection());
}
function update(dt) {
  game.move(humanId, ...(paused ? [0, 0] : currentDirection()));
  // Input changes still go out immediately. Render interpolation keeps ticking,
  // but fire, audio and elimination events only need processing on a new state.
  if (game instanceof RemoteArena && !game.pending && (!game.result || shownResult)) return;
  const living = game.players.map(p => p.alive);
  const stats = p => p.range + p.capacity + p.speed;
  const previousPlayers = game.players,
    oldIce = game.iceDamage,
    oldSpikes = game.spikes;
  const statsBefore = stats(game.players[humanId]);
  const oldGrid = game.grid,
    oldRevision = game.terrainRevision;
  const previousBombs = game.bombs;
  const oldTime = game.time;
  game.tick(dt);
  if (oldTime < RULES.hazardStart && game.time >= RULES.hazardStart) {
    hazardAt = visualTime;
    tick([70, 60, 140]);
    audio.hazard(game.arena);
  }
  if (oldRevision !== game.terrainRevision) {
    if (game.arena === 'ice' && game.iceDamage?.length) {
      const old = new Map(oldIce);
      for (const [cell, hits] of game.iceDamage)
        if (hits > (old.get(cell) ?? 0)) {
          audio.mechanism('ice', panOf(cell % WIDTH));
          break;
        }
    }
    for (let y = game.arena === 'lab' ? 0 : 1; y < HEIGHT - (game.arena === 'lab' ? 0 : 1); y++)
      for (let x = game.arena === 'lab' ? 0 : 1; x < WIDTH - (game.arena === 'lab' ? 0 : 1); x++) {
        const before = oldGrid[y][x],
          after = game.tile(x, y);
        if (before === 'fragile' && after === 'floor') {
          crateBreaks.set(key(x, y), visualTime);
          audio.crate(panOf(x));
        }
        if (game.arena === 'classic' && before !== 'solid' && after === 'solid') {
          wallImpacts.set(key(x, y), visualTime);
          audio.thud(panOf(x));
        }
        if (
          game.arena === 'jungle' &&
          ((before === 'solid' && after === 'floor') || (before === 'floor' && after === 'solid'))
        )
          audio.mechanism('gate', panOf(x));
        if (before !== 'hazard' && after === 'hazard') {
          floodBirths.set(key(x, y), visualTime);
          if (game.arena === 'ice' || game.arena === 'jungle')
            audio.mechanism(game.arena === 'ice' ? 'snow' : 'jungle', panOf(x));
        }
        if (before !== 'void' && after === 'void') {
          floorFalls.set(key(x, y), { at: visualTime, material: before });
          if (['volcano', 'desert', 'ice', 'lab'].includes(game.arena))
            audio.mechanism(game.arena, panOf(x));
        }
      }
    if (game.arena === 'desert') {
      // Each group of connected tiles sunk together is one giant-worm bite.
      const sunk = new Set(
        [...floorFalls].filter(([, fall]) => fall.at === visualTime).map(([c]) => c),
      );
      for (const seed of sunk) {
        const cells = [seed];
        sunk.delete(seed);
        for (let i = 0; i < cells.length; i++)
          for (const n of [cells[i] - WIDTH, cells[i] + WIDTH, cells[i] - 1, cells[i] + 1])
            if (sunk.delete(n)) cells.push(n);
        bites.push({ cells, at: visualTime });
      }
    }
  }
  for (const worm of game.worms ?? []) {
    const id = `${worm.at}:${worm.cells}`;
    if (!blastWorms.has(id)) blastWorms.set(id, worm);
    if (oldTime < worm.at && game.time >= worm.at)
      audio.mechanism('desert', panOf(worm.cells[0] % WIDTH));
  }
  let newFire = 0,
    fireX = 0;
  for (const cell of game.fire.keys()) {
    if (!fireBirths.has(cell)) {
      fireBirths.set(cell, { at: visualTime, links: 0 });
      tick(20); // a chain reaction ticks once per 80 ms
      newFire++;
      fireX += cell % WIDTH;
    }
    const neighbors = [cell - WIDTH, cell + 1, cell + WIDTH, cell - 1];
    const trace = fireBirths.get(cell);
    for (let d = 0; d < 4; d++) {
      if ((d === 1 && cell % WIDTH === WIDTH - 1) || (d === 3 && cell % WIDTH === 0)) continue;
      if (game.fire.has(neighbors[d])) trace.links |= 1 << d;
    }
    // The trail forms under the flames, TRAIL_LEAD seconds before they die.
    const trail = cooling.get(cell) ?? { start: -Infinity };
    trail.start = Math.max(trail.start, game.fire.get(cell) - TRAIL_LEAD);
    trail.links = trace.links;
    cooling.set(cell, trail);
  }
  for (const cell of fireBirths.keys()) if (!game.fire.has(cell)) fireBirths.delete(cell);
  if (newFire) {
    audio.explosion(newFire / 5, panOf(fireX / newFire), game.arena);
    for (const b of previousBombs) {
      const mark = fireBirths.get(key(b.x, b.y));
      if (mark && mark.at === visualTime && !game.bombs.some(live => live.id === b.id))
        mark.origin = true;
    }
  }
  // Local placement may have updated the WASM snapshot before this frame.
  let newest = lastAudibleBomb;
  for (const b of game.bombs)
    if (b.id > lastAudibleBomb) {
      audio.place(panOf(b.x));
      newest = Math.max(newest, b.id);
    }
  lastAudibleBomb = newest;
  for (const p of game.players) {
    const before = previousPlayers[p.id];
    if (before.frozen !== p.frozen && p.alive)
      audio.mechanism(p.frozen ? 'freeze' : 'thaw', panOf(p.x));
    if (game.arena === 'lab' && p.alive && Math.abs(before.x - p.x) > WIDTH / 2)
      audio.mechanism('portal', panOf(p.x));
  }
  if (game.arena === 'jungle')
    for (const [i, [cell, state]] of (game.spikes ?? []).entries()) {
      if (state === 2 && oldSpikes?.[i]?.[1] !== 2) audio.mechanism('spike', panOf(cell % WIDTH));
    }
  if (stats(game.players[humanId]) > statsBefore) audio.powerup();
  for (const p of game.players) {
    if (!living[p.id] || p.alive) continue;
    eliminations.set(p.id, {
      x: p.x,
      y: p.y,
      at: visualTime,
      deathX: p.deathX,
      deathY: p.deathY,
      blastX: p.blastX,
      blastY: p.blastY,
      buried: game.arena === 'ice' && game.tile(p.deathX, p.deathY) === 'hazard',
      // Lava, space and the temple's poison water swallow a player.
      fall:
        game.tile(p.deathX, p.deathY) === 'void' ||
        (game.arena === 'jungle' && game.tile(p.deathX, p.deathY) === 'hazard'),
    });
    audio.eliminated(p.id === humanId, eliminations.get(p.id).fall, panOf(p.x));
  }
  if (game.result && !shownResult) showResult(game.result);
}
function paintRect(context, x, y, w, h, r, fill) {
  context.fillStyle = fill;
  context.beginPath();
  context.roundRect(x, y, w, h, r);
  context.fill();
}
function rect(x, y, w, h, r, fill) {
  paintRect(ctx, x, y, w, h, r, fill);
}
function powerIcon(kind, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#243247';
  if (kind === 0) {
    ctx.fillStyle = '#61d7c0';
    ctx.beginPath();
    ctx.moveTo(-6, -11);
    ctx.lineTo(3, -11);
    ctx.lineTo(3, -1);
    ctx.lineTo(10, 3);
    ctx.quadraticCurveTo(14, 8, 8, 9);
    ctx.lineTo(-8, 9);
    ctx.lineTo(-8, 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fff6ce';
    ctx.beginPath();
    ctx.moveTo(-5, -4);
    ctx.lineTo(1, -4);
    ctx.moveTo(-5, 0);
    ctx.lineTo(1, 0);
    ctx.stroke();
    ctx.strokeStyle = '#243247';
    ctx.beginPath();
    ctx.moveTo(-13, -4);
    ctx.lineTo(-10, -4);
    ctx.moveTo(-14, 1);
    ctx.lineTo(-11, 1);
    ctx.stroke();
  } else if (kind === 1) {
    ctx.fillStyle = '#ffb45e';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        r = i % 2 ? 6 : 13;
      const px = Math.cos(a) * r,
        py = Math.sin(a) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff3bd';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    for (const [bx, by] of [
      [5, -4],
      [-4, 4],
    ]) {
      ctx.strokeStyle = '#243247';
      ctx.beginPath();
      ctx.moveTo(bx, by - 7);
      ctx.quadraticCurveTo(bx + 1, by - 13, bx + 6, by - 10);
      ctx.stroke();
      ctx.fillStyle = '#526178';
      ctx.beginPath();
      ctx.arc(bx, by, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dceafa';
      ctx.beginPath();
      ctx.arc(bx - 3, by - 3, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
// Cached terrain is split into one floor canvas and one block canvas per row.
// Lab warnings remove shaking tiles from the cache; they are redrawn live.
const terrainShaken = () => new Set(game.arena === 'lab' ? game.warnings.map(([c]) => c) : []);
const outside = (x, y) => x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT;
function terrainHoles() {
  const holes = [];
  for (let y = -1; y <= HEIGHT; y++)
    for (let x = -1; x <= WIDTH; x++)
      if (outside(x, y) || game.tile(x, y) === 'void') holes.push([x, y]);
  return holes;
}
function drawFloorCell(x, y, shaken, damagedIce) {
  if (outside(x, y) || game.tile(x, y) === 'void' || shaken.has(key(x, y))) return;
  const px = x * TILE,
    py = y * TILE;
  floorTile(floorContext, px, py, x + y, game.arena);
  if (game.arena === 'ice' && damagedIce.has(key(x, y))) {
    const hits = damagedIce.get(key(x, y));
    iceFracture(floorContext, px, py, hits);
  }
  if (game.tile(x, y) === 'hazard' && game.arena !== 'ice' && game.arena !== 'jungle')
    themedHazard(floorContext, px, py, game.arena, 0);
}
function drawBlockRow(y, shaken) {
  const c = blockRows[y].context;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, VIEW_WIDTH, BLOCK_HEIGHT);
  c.translate(PAD, BLOCK_TOP - y * TILE);
  const centerX = Math.floor(WIDTH / 2),
    centerY = Math.floor(HEIGHT / 2);
  const doors = new Map(
    (game.doors ?? []).map(([cell, trigger]) => [cell, doorDirection(cell, trigger)]),
  );
  for (let x = 0; x < WIDTH; x++) {
    const tile = game.tile(x, y),
      px = x * TILE,
      py = y * TILE;
    if (tile === 'void' || shaken.has(key(x, y))) continue;
    // The temple and the Lab core are drawn as large depth-sorted objects.
    if (game.arena === 'jungle' && Math.abs(x - centerX) <= 2 && Math.abs(y - centerY) <= 1)
      continue;
    if (tile === 'solid' && doors.has(key(x, y))) {
      templeDoor(c, px, py, doors.get(key(x, y)));
      continue;
    }
    const labCoreCell =
      game.arena === 'lab' && Math.abs(x - centerX) <= 1 && Math.abs(y - centerY) <= 1;
    if (tile === 'solid' && !labCoreCell && !themedBlock(c, px, py, game.arena, false, key(x, y)))
      mineBlock(c, px, py, key(x, y));
    if (tile === 'fragile' && !themedBlock(c, px, py, game.arena, true, key(x, y)))
      mineCrate(c, px, py, key(x, y));
  }
}
// Seen between floor slabs and at rounded hole corners; Dunes sand is one
// continuous surface, so its base is sand too.
const terrainBase = () => (game.arena === 'desert' ? '#c99d62' : '#16191f');
function drawFloor(shaken, damagedIce) {
  floorContext.clearRect(-PAD, -PAD, VIEW_WIDTH, VIEW_HEIGHT);
  floorContext.fillStyle = terrainBase();
  floorContext.fillRect(-PAD, -PAD, VIEW_WIDTH, VIEW_HEIGHT);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) drawFloorCell(x, y, shaken, damagedIce);
  lavaHoles(floorContext, terrainHoles(), game.arena);
}
function drawTerrain() {
  const shaken = terrainShaken();
  drawFloor(shaken, new Map(game.iceDamage ?? []));
  for (let y = 0; y < HEIGHT; y++) drawBlockRow(y, shaken);
}
// Small terrain changes (crates, gates, cracks, collapses and Lab warnings)
// repaint only nearby cells, in the same order as a full redraw. A new hole can
// reshape pit outlines beyond its neighbourhood, so it redraws the whole floor
// layer (block rows stay incremental); other changes repaint each cell's 5x5 area.
function repaintTerrainCells(cells, holesChanged) {
  const shaken = terrainShaken();
  const damagedIce = new Map(game.iceDamage ?? []);
  if (holesChanged) drawFloor(shaken, damagedIce);
  else {
    const holes = terrainHoles();
    for (const c of cells) {
      const x = c % WIDTH,
        y = Math.floor(c / WIDTH);
      floorContext.save();
      floorContext.beginPath();
      floorContext.rect((x - 2) * TILE, (y - 2) * TILE, TILE * 5, TILE * 5);
      floorContext.clip();
      floorContext.fillStyle = terrainBase();
      floorContext.fillRect((x - 2) * TILE, (y - 2) * TILE, TILE * 5, TILE * 5);
      for (let ny = y - 3; ny <= y + 3; ny++)
        for (let nx = x - 3; nx <= x + 3; nx++) drawFloorCell(nx, ny, shaken, damagedIce);
      lavaHoles(floorContext, holes, game.arena);
      floorContext.restore();
    }
  }
  for (const y of new Set(cells.map(c => Math.floor(c / WIDTH)))) drawBlockRow(y, shaken);
}
// Everything a cached terrain cell depends on, keyed by cell index.
function terrainSignature() {
  const shaken = terrainShaken();
  const ice = new Map(game.iceDamage ?? []);
  const doors = new Map((game.doors ?? []).map(([cell, trigger]) => [cell, trigger]));
  const cells = [];
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      const c = key(x, y);
      cells.push(
        `${game.tile(x, y)}:${ice.get(c) ?? 0}:${shaken.has(c) ? 1 : 0}:${doors.get(c) ?? ''}`,
      );
    }
  return cells;
}
export function terrainLayersForTest() {
  return [terrain, ...blockRows.map(row => row.canvas)];
}
export function redrawTerrainForTest() {
  drawTerrain();
}
let terrainCells = null;
const IncrementalTerrainLimit = 12;
function refreshTerrain() {
  const warningKey = game.arena === 'lab' ? game.warnings.map(([c]) => c).join(',') : '';
  const revision = `${game.terrainRevision}|${warningKey}`;
  if (terrainArena === game && terrainRevision === revision) return;
  const cells = terrainSignature();
  const changed =
    terrainArena === game && terrainCells
      ? cells.flatMap((value, c) => (value === terrainCells[c] ? [] : [c]))
      : null;
  const holesChanged = changed?.some(
    c => cells[c].startsWith('void') || terrainCells[c].startsWith('void'),
  );
  if (changed && changed.length <= IncrementalTerrainLimit)
    repaintTerrainCells(changed, holesChanged);
  else drawTerrain();
  terrainCells = cells;
  terrainArena = game;
  terrainRevision = revision;
}
let templeRoof;
function draw() {
  const scene = [];
  const at = (depth, paint) => scene.push({ depth, paint });
  refreshTerrain();
  if (game.arena === 'volcano') lavaSurface(ctx, VIEW_WIDTH, VIEW_HEIGHT, visualTime);
  else arenaSurface(ctx, VIEW_WIDTH, VIEW_HEIGHT, visualTime, game.arena);
  ctx.save();
  ctx.translate(PAD, PAD);
  drawIceberg(ctx, game);
  ctx.restore();
  ctx.drawImage(terrain, 0, 0);
  ctx.save();
  ctx.translate(PAD, PAD);
  drawMechanisms(ctx, game, visualTime);
  if (game.arena === 'jungle') poisonPool(ctx, game, floodBirths, visualTime);

  for (const [cell, trace] of cooling) {
    const age = game.time - trace.start;
    if (age < 0) continue;
    if (age >= TRAIL_SECONDS || game.tile(cell % WIDTH, Math.floor(cell / WIDTH)) !== 'floor') {
      cooling.delete(cell);
      continue;
    }
    if (game.arena === 'lab')
      electricTrail(
        ctx,
        (cell % WIDTH) * 60,
        Math.floor(cell / WIDTH) * 60,
        age,
        trace.links,
        visualTime,
      );
    else if (game.arena !== 'ice' && game.arena !== 'classic')
      coolingStone(
        ctx,
        (cell % WIDTH) * 60,
        Math.floor(cell / WIDTH) * 60,
        age,
        trace.links,
        game.arena === 'desert',
      );
  }
  for (const p of game.players) {
    if (game.arena === 'lab' || p.alive || p.deathX < 0 || game.tile(p.deathX, p.deathY) !== 'void')
      continue;
    if (!floatingTools.has(p.id)) floatingTools.set(p.id, eliminations.get(p.id)?.at ?? visualTime);
    floatingPickaxe(
      ctx,
      p.deathX * 60 + 30,
      p.deathY * 60 + 35,
      p.id,
      colors[p.id],
      visualTime,
      visualTime - floatingTools.get(p.id),
      game.arena,
    );
  }
  for (const [c, deadline] of game.warnings) {
    if (game.tile(c % WIDTH, Math.floor(c / WIDTH)) === 'void') continue;
    const progress = Math.max(0, 1 - (deadline - game.time) / 2);
    if (game.arena === 'lab') continue;
    if (game.arena !== 'volcano')
      themedHazard(
        ctx,
        (c % WIDTH) * 60,
        Math.floor(c / WIDTH) * 60,
        game.arena,
        visualTime,
        progress,
      );
    else floorCrack(ctx, (c % WIDTH) * 60, Math.floor(c / WIDTH) * 60, progress, game.arena);
    // Classic: in the last quarter second of its warning the wall drops.
    if (game.arena === 'classic' && progress > 0.875)
      at(Math.floor(c / WIDTH) * TILE + 30, () =>
        fallingWall(ctx, (c % WIDTH) * 60, Math.floor(c / WIDTH) * 60, (progress - 0.875) / 0.125),
      );
  }
  for (let y = 0; y < HEIGHT; y++)
    at(y * TILE + 30, () => ctx.drawImage(blockRows[y].canvas, -PAD, y * TILE - BLOCK_TOP));
  const indoors = (x, y) =>
    game.arena === 'jungle' && Math.abs(x - 7) < 1.5 && Math.abs(y - 6) < 1.5;
  const viewer = game.players[humanId],
    inside = viewer?.alive && indoors(viewer.x, viewer.y);
  if (game.arena === 'jungle') {
    if (!templeRoof) {
      templeRoof = document.createElement('canvas');
      templeRoof.width = 320;
      templeRoof.height = 216;
      sacredTree(templeRoof.getContext('2d'), 160, 112);
    }
    if (inside)
      for (let y = 5; y <= 7; y++)
        for (let x = 5; x <= 9; x++)
          if (game.tile(x, y) === 'solid')
            at(y * TILE + 50, () =>
              themedBlock(ctx, x * TILE, y * TILE, 'jungle', false, key(x, y)),
            );
    at(480, () => {
      ctx.save();
      ctx.globalAlpha = inside ? 0.2 : 1;
      ctx.drawImage(templeRoof, 7 * TILE + 30 - 160, 6 * TILE + 30 - 112);
      ctx.restore();
    });
  }
  if (game.arena === 'lab')
    for (const [c, deadline] of game.warnings)
      at(Math.floor(c / WIDTH) * TILE + 30, () =>
        shakingLabTile(
          ctx,
          c,
          Math.max(0, 1 - (deadline - game.time) / 2),
          visualTime,
          game,
          reduceMotion(),
        ),
      );
  drawAvalanche(ctx, game, visualTime, at);
  // Dunes worms: ground marks now, bodies sorted into the scene.
  for (let i = bites.length - 1; i >= 0; i--) {
    const age = visualTime - bites[i].at;
    if (age > 1.2) bites.splice(i, 1);
    else giantWormBite(ctx, bites[i].cells, age, at);
  }
  for (const [id, worm] of blastWorms) {
    if (wormGone(worm, game.time, RULES.wormStep)) blastWorms.delete(id);
    else blastWorm(ctx, worm, game.time, RULES.wormStep, at);
  }
  for (const [c, fall] of floorFalls) {
    const age = visualTime - fall.at;
    if (age >= (game.arena === 'lab' ? 2.2 : 0.95)) {
      floorFalls.delete(c);
      continue;
    }
    if (game.arena === 'lab') {
      if (Math.abs((c % WIDTH) - 7) <= 1 && Math.abs(Math.floor(c / WIDTH) - 6) <= 1) continue;
      const t = age / 2.2,
        x = (c % WIDTH) * 60 + 30 - 450,
        y = Math.floor(c / WIDTH) * 60 + 30 - 390;
      const angle = Math.atan2(y, x) + t * (2.1 + t);
      at(390 + Math.sin(angle) * Math.hypot(x, y) * (1 - t) ** 1.3, () =>
        orbitTile(ctx, c, age, fall.material, game),
      );
      continue;
    }
    fallingStone(
      ctx,
      (c % WIDTH) * 60,
      Math.floor(c / WIDTH) * 60,
      c,
      age,
      fall.material,
      game.arena,
    );
  }
  if (game.arena === 'lab') {
    for (const pair of game.portals ?? [])
      for (const c of pair)
        if (game.tile(c % WIDTH, Math.floor(c / WIDTH)) === 'floor') {
          const warning = game.warnings.find(([n]) => n === c),
            progress = warning ? Math.max(0, 1 - (warning[1] - game.time) / 2) : 0;
          at(Math.floor(c / WIDTH) * TILE + 55, () => portalBlock(ctx, c, visualTime, true));
          at(Math.floor(c / WIDTH) * TILE + 30, () => {
            ctx.save();
            if (!reduceMotion())
              ctx.translate(
                Math.sin(visualTime * 31 + c) * progress * 1.8,
                -(Math.sin(visualTime * 24 + c) ** 2) * progress * 2,
              );
            portalBlock(ctx, c, visualTime);
            ctx.restore();
          });
        }
    at(450, () => labCore(ctx, game, visualTime));
  }
  for (const c of game.fire.keys())
    at(Math.floor(c / WIDTH) * TILE + 30, () => {
      const mark = fireBirths.get(c);
      const pulse = (visualTime - (mark?.at ?? 0)) / 0.19;
      if (mark?.origin && pulse < 1 && !reduceMotion()) {
        ctx.save();
        ctx.globalAlpha = 0.48 * (1 - pulse);
        ctx.strokeStyle = game.arena === 'lab' || game.arena === 'desert' ? '#b7edff' : '#fff3c4';
        ctx.lineWidth = 3 - 2 * pulse;
        ctx.beginPath();
        ctx.ellipse(
          ((c % WIDTH) + 0.5) * TILE,
          (Math.floor(c / WIDTH) + 0.56) * TILE,
          12 + 25 * pulse,
          6 + 11 * pulse,
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();
      }
      if (game.arena === 'lab')
        chemicalSmoke(
          ctx,
          (c % WIDTH) * 60,
          Math.floor(c / WIDTH) * 60,
          c,
          visualTime,
          visualTime - (fireBirths.get(c)?.at ?? visualTime),
        );
      else
        flame(
          ctx,
          (c % WIDTH) * 60,
          Math.floor(c / WIDTH) * 60,
          c,
          visualTime,
          game.fire,
          visualTime - (fireBirths.get(c)?.at ?? visualTime),
          WIDTH,
          game.arena === 'desert',
        );
    });
  for (const [cell, landed] of wallImpacts) {
    const age = visualTime - landed;
    if (age >= WALL_IMPACT_SECONDS) {
      wallImpacts.delete(cell);
      continue;
    }
    // Dust settles around the wall's base: the wall itself covers it.
    at(Math.floor(cell / WIDTH) * TILE + 29, () =>
      wallImpact(ctx, (cell % WIDTH) * 60, Math.floor(cell / WIDTH) * 60, age, cell * 0.37),
    );
  }
  for (const [cell, born] of crateBreaks) {
    const age = visualTime - born;
    if (age >= 0.55) {
      crateBreaks.delete(cell);
      continue;
    }
    at(Math.floor(cell / WIDTH) * TILE + 30, () =>
      brokenCrate(
        ctx,
        (cell % WIDTH) * 60 + 30,
        Math.floor(cell / WIDTH) * 60 + 30,
        cell,
        age,
        game.arena,
      ),
    );
  }
  const liveBombs = new Set(game.bombs.map(b => b.id));
  for (const id of bombBirths.keys()) if (!liveBombs.has(id)) bombBirths.delete(id);
  for (const b of game.bombs) {
    if (!bombBirths.has(b.id)) bombBirths.set(b.id, visualTime);
    let bx = b.x,
      by = b.y;
    if (game.arena === 'lab') {
      // Belts move a flask a whole tile per step; the engine says where it
      // goes next and how far the step is, so it glides with the belt.
      // An instant portal intake (not a belt step) still plays the trip.
      // (A belt step through a portal was already shown via beltTo.)
      const seen = bombTrips.get(b.id),
        here = key(b.x, b.y);
      if (seen && Math.abs(seen.x - b.x) > 2 && !seen.trip && seen.beltTo !== here)
        seen.trip = { from: seen.x, to: b.x, at: visualTime };
      const trip = seen?.trip;
      bombTrips.set(b.id, { x: b.x, trip, beltTo: b.beltTo });
      if (trip) {
        const t = Math.min(1, (visualTime - trip.at) / PORTAL_TRIP);
        bx = portalTrip(trip.from, trip.to, t);
        if (t === 1) delete bombTrips.get(b.id).trip;
      } else if (b.beltTo >= 0) {
        const tx = b.beltTo % WIDTH,
          ty = Math.floor(b.beltTo / WIDTH),
          phase = game.beltPhase ?? 0;
        if (Math.abs(tx - b.x) + Math.abs(ty - b.y) <= 1) {
          bx = b.x + (tx - b.x) * phase;
          by = b.y + (ty - b.y) * phase;
        } else bx = portalTrip(b.x, tx, phase); // through a portal
      }
      at(by * TILE + 30, () =>
        chemicalBomb(
          ctx,
          bx * 60 + 30,
          by * 60 + 31,
          colors[b.owner],
          Math.max(0, b.at - game.time),
          RULES.fuse,
          visualTime - bombBirths.get(b.id),
          visualTime,
        ),
      );
    } else
      at(by * TILE + 30, () =>
        (game.arena === 'desert' ? plasmaBomb : bomb)(
          ctx,
          b.x * 60 + 30,
          b.y * 60 + 31,
          colors[b.owner],
          Math.max(0, b.at - game.time),
          RULES.fuse,
          visualTime - bombBirths.get(b.id),
          visualTime,
        ),
      );
  }
  const drawPlayers = [...game.players].sort(
    (a, b) => a.y - b.y || Number(a.id === 0) - Number(b.id === 0) || a.id - b.id,
  );
  for (const p of drawPlayers) {
    if (!p.alive) continue;
    const alpha = running && !paused ? Math.min(1, accumulator / STEP) : 1;
    const [gx, gy] = remoteClient
      ? game.position(p, performance.now())
      : [p.previousX + (p.x - p.previousX) * alpha, p.previousY + (p.y - p.previousY) * alpha];
    let x = gx * 60 + 30;
    let y = gy * 60 + 28;
    let pose = poses.get(p.id);
    if (!pose) {
      pose = { faceX: 0, faceY: 1, leanX: 0, leanY: 0, pace: 0, phase: 0 };
      poses.set(p.id, pose);
    }
    // Engine positions can snap (a flask pushing a rider, aligning onto a belt,
    // a portal). The figure never jumps: snaps glide out over ~70 ms, and a
    // portal trip shows the player going in one side and out of the other.
    const snapX = p.x - (pose.lastX ?? p.x),
      snapY = p.y - (pose.lastY ?? p.y);
    const normalStep = (10 * animationDelta + 0.25) * (pose.lastX === undefined ? 0 : 1);
    if (Math.hypot(snapX, snapY) > normalStep && pose.lastX !== undefined) {
      if (game.arena === 'lab' && Math.abs(snapX) > 2 && Math.abs(snapY) < 0.01)
        pose.portal = { from: pose.lastX, to: p.x, at: visualTime };
      else if (!remoteClient && Math.hypot(snapX, snapY) < 2) {
        pose.offX = (pose.offX ?? 0) - snapX;
        pose.offY = (pose.offY ?? 0) - snapY;
      }
    }
    pose.lastX = p.x;
    pose.lastY = p.y;
    const settle = Math.exp(-animationDelta / 0.07);
    pose.offX = (pose.offX ?? 0) * settle;
    pose.offY = (pose.offY ?? 0) * settle;
    x += pose.offX * 60;
    y += pose.offY * 60;
    if (pose.portal) {
      const t = Math.min(1, (visualTime - pose.portal.at) / PORTAL_TRIP);
      x = portalTrip(pose.portal.from, pose.portal.to, t) * 60 + 30;
      if (t === 1) delete pose.portal;
    }
    const dx = p.x - p.previousX,
      dy = p.y - p.previousY;
    const moving = running && Math.abs(dx) + Math.abs(dy) > 0.0001;
    if (moving) {
      pose.faceX = Math.sign(dx);
      pose.faceY = Math.sign(dy);
    }
    const smoothing = Math.min(1, animationDelta * 14);
    pose.pace += ((moving ? 1 : 0) - pose.pace) * smoothing;
    pose.leanX += ((moving ? pose.faceX : 0) - pose.leanX) * smoothing;
    pose.leanY += ((moving ? pose.faceY : 0) - pose.leanY) * smoothing;
    pose.phase += (animationDelta * 18 * pose.pace * p.speed) / 6.25;
    const partyAge = visualTime - celebrationAt;
    pose.happy =
      !!game.result &&
      game.result.winner !== null &&
      game.players[game.result.winner].team === p.team;
    pose.jump =
      pose.happy && !reduceMotion() && partyAge < 1.35
        ? Math.sin(((partyAge % 0.45) / 0.45) * Math.PI) * 12
        : 0;
    if (pose.happy) {
      pose.faceX = 0;
      pose.faceY = 1;
      pose.leanX = 0;
      pose.pace = 0;
    }
    if (!inside && indoors(p.x, p.y)) continue;
    at(y + 2, () => {
      ctx.save();
      explorer(ctx, x, y, p.id, colors[p.id], visualTime, pose, false, game.arena);
      if (p.frozen) iceShell(ctx, x, y, p.breakIce / 1.2);
      else if (game.arena === 'ice') freezingFrost(ctx, x, y, p.stillFor, visualTime);
      ctx.restore();
      if (p.id === humanId) {
        ctx.save();
        ctx.fillStyle = '#f4fff4';
        ctx.strokeStyle = '#193832';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y - 29 - pose.jump);
        ctx.lineTo(x - 9, y - 40 - pose.jump);
        ctx.lineTo(x + 9, y - 40 - pose.jump);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }
    });
  }
  if (
    game.gemTrial &&
    game.gemCell >= 0 &&
    game.tile(game.gemCell % WIDTH, Math.floor(game.gemCell / WIDTH)) === 'floor'
  ) {
    const x = (game.gemCell % WIDTH) * 60 + 30,
      y = Math.floor(game.gemCell / WIDTH) * 60 + 24 + Math.sin(visualTime * 3) * 3;
    at(Math.floor(game.gemCell / WIDTH) * 60 + 30, () => {
      ctx.fillStyle = '#86f5c7';
      ctx.strokeStyle = '#e0ffdf';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - 15);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 15);
      ctx.lineTo(x - 12, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
  }
  for (const item of game.pickups) {
    if (game.fire.has(key(item.x, item.y))) continue;
    const x = item.x * 60 + 30,
      y = item.y * 60 + 30;
    // A floating token with its shadow on the floor, bobbing gently.
    const lift = 9 + Math.sin(visualTime * 3 + item.x * 1.3 + item.y) * 2.5;
    at(y, () => {
      ctx.fillStyle = '#07121a55';
      ctx.beginPath();
      ctx.ellipse(x, y + 12, 13 - lift * 0.3, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      rect(x - 15, y - 12 - lift, 30, 30, 8, '#a59a6c');
      rect(x - 15, y - 15 - lift, 30, 30, 8, '#efe9c0');
      powerIcon(item.kind, x, y - lift);
    });
  }
  // Death marks lie on the ground of their tile: under that tile's fire and
  // anything standing further south; buried skis poke out of the snow.
  for (const p of game.players)
    if (!p.alive && p.deathX >= 0 && game.tile(p.deathX, p.deathY) !== 'void') {
      if (!inside && indoors(p.deathX, p.deathY)) continue;
      const x = p.deathX * 60 + 30,
        y = p.deathY * 60 + 30;
      if (game.arena === 'ice' && game.tile(p.deathX, p.deathY) === 'hazard') {
        at(y + 30.5, () => skiMarker(ctx, x, y, colors[p.id], visualTime));
        continue;
      }
      at(y - 0.1, () => {
        ctx.lineCap = 'round';
        for (const [width, color] of [
          [6, '#10232cbb'],
          [3, colors[p.id]],
        ]) {
          ctx.lineWidth = width;
          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.moveTo(x - 7, y - 7);
          ctx.lineTo(x + 7, y + 7);
          ctx.moveTo(x + 7, y - 7);
          ctx.lineTo(x - 7, y + 7);
          ctx.stroke();
        }
      });
    }
  // A quick squash-and-pop, with a fading ring and colored sparks.
  for (const [id, e] of eliminations) {
    const age = visualTime - e.at;
    if (game.arena === 'jungle' && Math.abs(e.x - 7) < 1.5 && Math.abs(e.y - 6) < 1.5) continue;
    if (e.buried) {
      if (age > 0.8) eliminations.delete(id);
      continue;
    }
    const flight = !e.fall && e.blastX >= 0 && !reduceMotion();
    let t = age / (e.fall ? 1.05 : flight ? 1.35 : 0.6);
    if (t >= 1) {
      eliminations.delete(id);
      continue;
    }
    // Sort the projected ground position; height only offsets the artwork.
    let groundX = e.x * TILE + 30,
      groundY = e.y * TILE + 28,
      lift = 0,
      spin = 0;
    if (flight) {
      let dx = e.x - e.blastX,
        dy = e.y - e.blastY;
      if (Math.hypot(dx, dy) < 0.01) {
        dx = id % 2 ? 1 : -1;
        dy = -0.4;
      }
      const progress = Math.min(1, age),
        travel = (150 * (1 - (1 - progress) ** 2)) / Math.hypot(dx, dy);
      groundX += dx * travel;
      groundY += dy * travel;
      lift = Math.sin(progress * Math.PI) * 55;
      spin = progress * Math.PI * 3 * Math.sign(dx || 1);
    }
    const paint = () => {
      const x = groundX,
        y = groundY - lift;
      if (flight) {
        if (age < 1) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(spin);
          explorer(ctx, 0, 0, id, colors[id], visualTime, null, true, game.arena);
          ctx.restore();
          return;
        }
      }
      const pop = flight ? (age - 1) / 0.35 : t;
      if (e.fall && game.arena === 'lab') {
        const phase = Math.min(1, age / 1.05),
          cx = (WIDTH / 2) * 60,
          cy = (HEIGHT / 2) * 60;
        const angle = Math.atan2(y - cy, x - cx) + phase * 2.7,
          dist = Math.hypot(x - cx, y - cy) * (1 - phase);
        ctx.save();
        ctx.translate(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist);
        ctx.rotate(phase * 4);
        ctx.scale(1 - phase * 0.95, 1 - phase * 0.95);
        ctx.globalAlpha = 1 - phase;
        explorer(ctx, 0, 0, id, colors[id], visualTime, null, true, game.arena);
        ctx.restore();
        return;
      }
      if (e.fall) {
        const sink = Math.min(1, age / 0.65),
          px = e.deathX * 60,
          py = e.deathY * 60;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(px + 7, py + 8, 46, 46, 12);
        ctx.clip();
        if (sink < 1) {
          ctx.save();
          ctx.globalAlpha = 1 - Math.max(0, (sink - 0.55) / 0.45);
          ctx.translate(x + (px + 30 - x) * sink, y + sink * 24);
          ctx.rotate(sink * 0.3);
          ctx.scale(1 - sink * 0.65, 1 - sink * 0.65);
          explorer(ctx, 0, 0, id, colors[id], visualTime, null, true, game.arena);
          ctx.restore();
        }
        if (game.arena === 'volcano') lavaSplash(ctx, px + 30, py + 43, age - 0.4, 1);
        ctx.restore();
        return;
      }
      t = pop;
      ctx.save();
      ctx.globalAlpha = 1 - pop;
      ctx.strokeStyle = colors[id];
      ctx.lineWidth = 3 * (1 - t);
      ctx.beginPath();
      ctx.arc(x, y, 10 + t * 28, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4,
          r = 12 + t * 32;
        ctx.fillStyle = i % 2 ? colors[id] : '#fff0bc';
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r - t * 8, 3 * (1 - t) + 1, 0, Math.PI * 2);
        ctx.fill();
      }
      if (t < 0.5) {
        ctx.translate(x, y - 18 * Math.sin(t * Math.PI));
        ctx.rotate(t * 3);
        const scale = 1 - t * 2;
        ctx.scale(scale, scale);
        explorer(ctx, 0, 0, id, colors[id], visualTime, null, true, game.arena);
      }
      ctx.restore();
    };
    at(groundY + 4, paint);
  }
  paintScene(scene);
  ctx.restore();
}
function updateHud() {
  if (game.sandbox) sandbox.render();
  setText('pauseLabel', paused ? 'Resume' : 'Pause');
  el('pauseMenu').hidden = !(paused && running);
  if (paused) setText('pauseConnection', remoteClient?.transportLabel || 'TAKE A BREATHER');
  el('pause').setAttribute('aria-label', paused ? 'Resume game' : 'Pause game');
  const arenaInfo = ARENAS.find(a => a.id === game.arena);
  setText(
    'round',
    remoteClient?.waitingNextRound
      ? 'Reconnected · Back next round'
      : `${arenaInfo.name} · ${layoutNames[game.layout]} · ${game.round} / 7`,
  );
  const headline = el('hazardAlert').querySelector('strong'),
    detail = el('hazardAlert').querySelector('span');
  if (headline.textContent !== arenaInfo.hazard) headline.textContent = arenaInfo.hazard;
  const from =
    game.avalanche?.[0] > 0
      ? 'WEST'
      : game.avalanche?.[0] < 0
        ? 'EAST'
        : game.avalanche?.[1] > 0
          ? 'NORTH'
          : 'SOUTH';
  const message =
    game.arena === 'ice'
      ? `Avalanche approaching from the ${from.toLowerCase()}!`
      : arenaInfo.message;

  if (detail.textContent !== message) detail.textContent = message;
  const collapse = game.time >= RULES.hazardStart;
  const duration = collapse ? RULES.roundLimit - RULES.hazardStart : RULES.hazardStart;
  const remaining = Math.max(
    0,
    Math.ceil((collapse ? RULES.roundLimit : RULES.hazardStart) - game.time),
  );
  setText(
    'timer',
    `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(
      2,
      '0',
    )}`,
  );
  setText(
    'timerPhase',
    collapse && game.arena === 'ice'
      ? `SNOW FROM ${from}`
      : collapse
        ? 'SAFE TIME LEFT'
        : 'UNTIL HAZARD',
  );
  el('clock').classList.toggle('danger', collapse);
  el('clock').classList.toggle('urgent', remaining <= 10);
  el('clock').style.setProperty('--remaining', `${(remaining / duration) * 100}%`);
  const hazardAge = visualTime - hazardAt;
  el('hazardAlert').hidden =
    !(
      (game.arena === 'ice' &&
        game.time >= RULES.hazardStart - 5 &&
        game.time < RULES.hazardStart) ||
      hazardAge < 3
    ) || !!game.result;
  // Volcano's earthquake at the hazard start; Classic walls thump as they land.
  const lastImpact = Math.min(
    ...[...wallImpacts.values()].map(landed => visualTime - landed),
    Infinity,
  );
  const quake =
    game.arena === 'volcano' && hazardAge < 0.85 && !game.result
      ? 1 - hazardAge / 0.85
      : lastImpact < 0.15
        ? 0.6 * (1 - lastImpact / 0.15)
        : 0;
  const reducedMotion = reduceMotion();
  canvas.style.transform = '';
  canvas.parentElement.style.transform =
    quake && !reducedMotion
      ? `translate(${Math.sin(hazardAge * 91) * quake * 4}px,${
          Math.sin(hazardAge * 73) * quake * 3
        }px)`
      : '';
  const links = game.players.map(p => remoteClient?.linkLabel?.(p.id) || '');
  const signature =
    links.join('/') + game.players.map(p => Number(p.alive)).join('') + ':' + game.scores.join(',');
  if (signature !== playersSignature) {
    // Sorted by round wins; each card glides from its old place to its new one.
    const board = el('players'),
      before = new Map([...board.children].map(e => [e.dataset.id, e.getBoundingClientRect().top]));
    board.innerHTML = game.players
      .filter(p => p.active || links[p.id] === 'Left')
      .sort((l, r) => game.scores[r.id] - game.scores[l.id] || l.id - r.id)
      .map(p => {
        const status = `${game.teamMode ? (p.team === 0 ? ', Team Mint' : ', Team Amber') : ''}${p.alive ? '' : ', out'}`;
        return `<div class="player ${p.alive ? '' : 'is-out'}${game.teamMode ? ` team-${p.team}` : ''}" data-id="${p.id}" style="--color:${colors[p.id]}" aria-label="${escapeText(names[p.id])}${status}, ${game.scores[p.id]} of 3 round wins"><span class="player-identity"><span class="player-name">${escapeText(names[p.id])}</span>${links[p.id] ? `<small class="player-link">${signalBars(links[p.id])}${escapeText(links[p.id])}</small>` : ''}</span><span class="round-pips">${[0, 1, 2].map(i => `<i class="${i < game.scores[p.id] ? 'earned' : ''}"></i>`).join('')}</span><span class="score-count">${game.scores[p.id]} / 3</span></div>`;
      })
      .join('');
    trackScoreList();
    if (!reduceMotion())
      for (const card of board.children) {
        const shift = (before.get(card.dataset.id) ?? 0) - card.getBoundingClientRect().top;
        if (before.has(card.dataset.id) && Math.abs(shift) > 1)
          card.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], {
            duration: 450,
            easing: 'cubic-bezier(.2,.8,.2,1)',
          });
      }
    playersSignature = signature;
  }
  const you = game.players[humanId];
  const active = game.bombs.filter(b => b.owner === humanId).length;
  showLevel('speed', 1 + Math.ceil(Math.max(0, you.speed - 6.25) - 1e-9));
  setText('speedValue', Math.round((you.speed / 6.25) * 100) + '%');
  showLevel('blast', you.range - 1);
  setText('blastValue', you.range + ' tiles');
  showLevel('bomb', you.capacity);
  setText('bombValue', you.capacity - active + ' / ' + you.capacity);
  el('touchBomb').disabled = !running || paused || !you.alive || active >= you.capacity;
}
// Power-up level: one cell per level (filled as power-ups are collected) and a
// MAX badge once the stat cannot grow further.
function showLevel(stat, level) {
  const bar = el(`${stat}Cells`),
    label = `Level ${level} of ${bar.children.length}`;
  if (bar.getAttribute('aria-label') === label) return;
  const cells = bar.children;
  for (let i = 0; i < cells.length; i++) cells[i].classList.toggle('filled', i < level);
  bar.setAttribute('aria-label', label);
  el(`${stat}Max`).hidden = level < cells.length;
}
export function renderFrame(now) {
  const delta = Math.max(0, Math.min(0.1, (now - last) / 1000 || 0));
  last = now;
  animationDelta = paused ? 0 : delta;
  if (!paused) visualTime += delta;
  if (revealAt && visualTime >= revealAt) {
    el('overlay').hidden = false;
    revealAt = 0;
  }
  if (advanceAt && !revealAt) {
    const left = advanceAt - visualTime;
    if (left <= 0 && !remoteClient) nextRound();
    else setText('nextRound', `Round ${game.round + 1} starts in ${Math.max(1, Math.ceil(left))}`);
  }
  // Offline rounds wait for the countdown; a LAN host holds its own simulation.
  if (
    running &&
    !sandbox.editing &&
    (!paused || remoteClient) &&
    (remoteClient || visualTime >= startsAt)
  ) {
    accumulator += delta;
    const steps = Math.floor((accumulator + 1e-10) / STEP);
    if (steps > 0) {
      update(steps * STEP);
      accumulator = Math.max(0, accumulator - steps * STEP);
    }
  } else accumulator = 0;
  const intro = startsAt - visualTime;
  el('countdown').hidden = !running || intro <= -0.6;
  const count = running && intro > -0.6 ? Math.max(0, Math.ceil(intro)) : null;
  if (count !== lastCount && count !== null && !paused) audio.countdown(count);
  lastCount = count;
  if (ducked !== (running && paused)) audio.duck((ducked = running && paused));
  setText('countdown', intro > 0 ? String(Math.ceil(intro)) : 'GO!');
  renderRematch();
  if (game) {
    draw();
    updateHud();
  }
}
function frame(now) {
  renderFrame(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

showMainMenu();
document.querySelectorAll('[data-arena]').forEach(b => {
  b.querySelector('.arena-preview').innerHTML = arenaIcon(ARENAS[Number(b.dataset.arena)].id);
});
// The logo stays about 1.5 s from page start (including engine load), then fades.
const OPENING_MS = reduceMotion() ? 300 : 1500,
  OPENING_FADE_MS = 250;
setTimeout(
  () => {
    el('opening').classList.add('leaving');
    setTimeout(() => {
      el('opening').hidden = true;
      document.body.dataset.ready = 'true';
    }, OPENING_FADE_MS);
  },
  Math.max(0, OPENING_MS - OPENING_FADE_MS - performance.now()),
);
const entry = new URLSearchParams(location.search);
if (entry.has('connect') || entry.has('joinVersion')) {
  history.replaceState(null, '', location.pathname);
  lobby.connectHere(entry.get('joinVersion'));
}
