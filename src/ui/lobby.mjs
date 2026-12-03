import { signalBars } from './link-quality.mjs';
import { installRanked } from './ranked.mjs';
import { roomCode, parseRoomCode } from './room-code.mjs';
import { VERSION, mismatch } from './version.mjs';
import { occupied, lobbyConfig, initialChairs, chairTeam, exchangeChairs } from './lineup.mjs';
import { LanClient } from './network.mjs';
import { explorer } from './visuals.mjs';

// Arenas, by engine theme index. `order` is the carousel order (Classic first).
export const ARENAS = [
  {
    id: 'volcano',
    name: 'Volcano',
    tagline: 'Lava & collapsing rock',
    description:
      'You stop at lava edges. When the clock runs out, move off cracking rock before it falls.',
    hazard: 'GROUND UNSTABLE',
    message: 'The volcano is breaking apart!',
  },
  {
    id: 'jungle',
    name: 'Wildgrove',
    tagline: 'One-way gates & poison flood',
    description:
      'A temple maze with spike traps and one-way gates. At 1:20 poison water floods out of the temple.',
    hazard: 'TEMPLE FLOOD',
    message: 'Poison water is pouring out of the temple!',
  },
  {
    id: 'ice',
    name: 'Frostfall',
    tagline: 'Slippery & breakable ice',
    description:
      'You slide on ice, fire cracks it, and standing still freezes you. At 1:20 an avalanche sweeps in.',
    hazard: 'AVALANCHE',
    message: 'An avalanche is coming—watch its direction!',
  },
  {
    id: 'lab',
    name: 'Lab',
    tagline: 'Conveyors & black hole',
    description:
      'Conveyor belts and edge portals move players and bombs. At 1:20 the core becomes a black hole.',
    hazard: 'CONTAINMENT LOST',
    message: 'The core has become a black hole!',
  },
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Blocks & closing walls',
    description:
      'Pillars and brick blocks, nothing else. At 1:20 walls start dropping in a spiral.',
    hazard: 'WALLS CLOSING IN',
    message: 'The arena is closing in!',
  },
  {
    id: 'desert',
    name: 'Dunes',
    tagline: 'Blast worms & giant worm',
    description:
      'Blasts can wake sandworms. You stop at open pits, but a giant worm can swallow the sand beneath you.',
    hazard: 'GIANT WORM',
    message: 'The giant worm is feeding!',
  },
];
const ARENA_ORDER = [4, 0, 1, 2, 3, 5];

const PAGES = {
  ranked: {
    panel: 'rankedPanel',
    title: 'Ranked arena',
    eyebrow: 'COMPETITIVE',
    text: 'Four players. One map. First to three round wins.',
  },
  home: { panel: 'homePanel', title: 'Blastirmish', text: 'Outsmart your rivals—and the arena.' },
  play: {
    panel: 'playPanel',
    title: 'Choose how to play',
    text: 'Play offline or meet friends on the same Wi-Fi.',
  },
  tutorial: {
    panel: 'tutorialPanel',
    title: 'How to play',
    eyebrow: 'FIELD GUIDE',
    text: 'Three things to know before your first blast.',
  },
  settings: { panel: 'menuSettingsPanel', title: 'Settings', text: 'Make yourself comfortable.' },
  discovery: {
    panel: 'discoveryPanel',
    title: 'Find your friends',
    text: 'Join a lobby on the same Wi-Fi or local network.',
  },
  nickname: {
    panel: 'nicknamePanel',
    title: 'Who’s playing?',
    text: 'Pick a nickname and jump in.',
  },
  lobby: {
    panel: 'lobbyPanel',
    title: 'Lobby',
    text: 'Everyone in this match: players and bots.',
    eyebrow: 'BUILD YOUR LINEUP',
  },
  map: {
    panel: 'mapPanel',
    title: 'Sandbox',
    text: 'Any arena, on your own. Add bots and tools once inside.',
  },
};
const SLOT_COLORS = ['#5dd9c0', '#f4b565', '#b497f5', '#ee879f'];
const NICKNAME_KEY = 'blastirmish.nickname';
const CROWN =
  '<svg viewBox="0 0 32 24" aria-hidden="true"><path d="M3 5l7 5 6-9 6 9 7-5-3 15H6Z" fill="#ffd46d"/><path d="M7 23h18" stroke="#fff1bd" stroke-width="2"/></svg>';
// 100% is a strong player with human reactions; 110% removes every handicap.
const skillName = skill =>
  skill >= 110
    ? 'Hardcore'
    : skill >= 100
      ? 'Master'
      : skill >= 75
        ? 'Expert'
        : skill >= 50
          ? 'Skilled'
          : skill >= 25
            ? 'Casual'
            : 'Beginner';
const ROBOT =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="2.5" r="1.8" fill="currentColor"/><rect x="4" y="7" width="16" height="13" rx="4" fill="currentColor"/><circle cx="9" cy="13" r="2" fill="#1d2d39"/><circle cx="15" cy="13" r="2" fill="#1d2d39"/></svg>';
// Seat portrait: the default character in the seat colour, drawn once per colour.
const portraits = new Map();
function portrait(seat) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  canvas.className = 'slot-portrait';
  canvas.setAttribute('aria-hidden', 'true');
  if (!portraits.has(seat)) {
    const art = document.createElement('canvas');
    art.width = art.height = 96;
    const c = art.getContext('2d');
    c.scale(2.6, 2.6);
    // The default character: the arena (and its gear) is chosen later.
    explorer(c, 18.5, 18, seat, SLOT_COLORS[seat], 0, { faceX: 0, faceY: 1 }, false, 'default');
    portraits.set(seat, art);
  }
  canvas.getContext('2d').drawImage(portraits.get(seat), 0, 0);
  return canvas;
}
// Guest names: a random adjective and noun, such as "Brave Badger".
const NAME_WORDS = [
  [
    'Brave',
    'Swift',
    'Lucky',
    'Sneaky',
    'Mighty',
    'Clever',
    'Fuzzy',
    'Bold',
    'Rapid',
    'Stormy',
    'Quiet',
    'Grumpy',
    'Cosmic',
    'Rusty',
    'Golden',
    'Wild',
    'Sly',
    'Jolly',
    'Fiery',
    'Frosty',
  ],
  [
    'Badger',
    'Falcon',
    'Banana',
    'Butterfly',
    'Comet',
    'Otter',
    'Rocket',
    'Pickle',
    'Walrus',
    'Lynx',
    'Raven',
    'Cactus',
    'Panda',
    'Beetle',
    'Viking',
    'Mole',
    'Yeti',
    'Gecko',
    'Goose',
    'Llama',
  ],
];
const randomNickname = () =>
  NAME_WORDS.map(words => words[Math.floor(Math.random() * words.length)]).join(' ');

// Menu pages, guest lobby and LAN room setup. The game module owns matches.
export function installLobby({ onLaunch, onHome, onName, onRemote, onDisconnect, onWaiting }) {
  const el = id => document.getElementById(id);
  const native = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.NearbyLobby;
  el('connectAddressForm').hidden = !!native;
  el('codeEntry').hidden = !native;
  el('showRoomCode').onclick = () => {
    el('codeValue').textContent = roomCode(client?.address);
    el('codeDialog').showModal();
  };
  el('codeForm').onsubmit = async e => {
    e.preventDefault();
    const ticket = ++joinTicket;
    try {
      const target = parseRoomCode(el('roomCodeInput').value);
      el('codeError').textContent = 'Contacting the host on Wi-Fi…';
      const { url } = await native.selectCode(target);
      if (page !== 'discovery' || ticket !== joinTicket) return;
      clearTimeout(refreshTimer);
      peer = { endpoint: url, native, byCode: true };
      ask('connect');
    } catch (error) {
      if (page === 'discovery' && ticket === joinTicket)
        el('codeError').textContent = error.message;
    }
  };
  let peer = null,
    refreshTimer;
  let closing = Promise.resolve();
  const setup = { mode: 'ffa', skill: 60, arena: 4, layout: 0 };
  let page = 'home',
    route = 'host',
    client = null,
    room = null,
    slots = [],
    chairs = initialChairs(),
    busy = false,
    capability = null,
    searchTicket = 0,
    joinTicket = 0,
    nickname = '';
  // Arena carousel: a swipeable strip of cards (CSS scroll snapping) with
  // arrows and dots. The card centred in the strip is the selected arena.
  const slides = ARENA_ORDER.map(index => {
    const arena = ARENAS[index],
      card = document.createElement('button');
    card.className = 'arena-slide';
    card.dataset.arena = index;
    card.setAttribute('role', 'option');
    card.innerHTML = '<span class="arena-preview"></span><strong></strong><small></small><p></p>';
    card.querySelector('strong').textContent = arena.name;
    card.querySelector('small').textContent = arena.tagline;
    card.querySelector('p').textContent = arena.description;
    card.onclick = () => chooseArena(index, true);
    return card;
  });
  el('arenaTrack').replaceChildren(...slides);
  el('arenaDots').replaceChildren(...slides.map(() => document.createElement('i')));
  function selectArena(index, scroll) {
    setup.arena = index;
    const at = ARENA_ORDER.indexOf(index);
    slides.forEach((card, i) => {
      card.classList.toggle('selected', i === at);
      card.setAttribute('aria-selected', String(i === at));
    });
    [...el('arenaDots').children].forEach((dot, i) => dot.classList.toggle('on', i === at));
    el('arenaPrev').disabled = at === 0;
    el('arenaNext').disabled = at === slides.length - 1;
    el('mapError').hidden = true;
    if (scroll) {
      userScroll = false;
      clearTimeout(settle);
      const track = el('arenaTrack'),
        card = slides[at];
      track.scrollTo({
        left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2,
        behavior: 'smooth',
      });
    }
  }
  function chooseArena(index, scroll) {
    if (page === 'lobby' && (!isLeader() || busy)) return;
    if (setup.arena === index) return;
    selectArena(index, scroll);
    if (page === 'lobby') changed();
  }
  const stepArena = by => {
    const at = ARENA_ORDER.indexOf(setup.arena) + by;
    if (at >= 0 && at < slides.length) chooseArena(ARENA_ORDER[at], true);
  };
  el('arenaPrev').onclick = () => stepArena(-1);
  el('arenaNext').onclick = () => stepArena(1);
  el('arenaTrack').onkeydown = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      stepArena(e.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  // After a swipe settles, the card nearest the centre is selected.
  let settle = 0,
    userScroll = false;
  for (const type of ['pointerdown', 'wheel'])
    el('arenaTrack').addEventListener(
      type,
      () => {
        userScroll = true;
      },
      { passive: true },
    );
  el('arenaTrack').onscroll = () => {
    clearTimeout(settle);
    if (!userScroll) return;
    settle = setTimeout(() => {
      const track = el('arenaTrack');
      if (!track.clientWidth) return;
      const middle = track.scrollLeft + track.clientWidth / 2;
      let nearest = 0;
      slides.forEach((card, i) => {
        const distance = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
        if (
          distance < Math.abs(slides[nearest].offsetLeft + slides[nearest].offsetWidth / 2 - middle)
        )
          nearest = i;
      });
      userScroll = false;
      if (ARENA_ORDER[nearest] !== setup.arena) chooseArena(ARENA_ORDER[nearest], false);
    }, 90);
  };
  selectArena(setup.arena, false);
  // The arena picker and Start button live in the lobby; Sandbox borrows them.
  function mountPicker(lobbyView) {
    el(lobbyView ? 'lobbyArenaSlot' : 'sandboxArenaSlot').append(el('arenaPicker'));
    el(lobbyView ? 'lobbyLaunchSlot' : 'mapPanel').append(el('launchMatch'));
    requestAnimationFrame(() => selectArena(setup.arena, true));
  }
  try {
    nickname = localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {}
  el('currentName').textContent = nickname;
  const ranked = installRanked({
    arenas: ARENAS,
    show,
    name: () => nickname,
    onGame: onRemote,
    onExit: onDisconnect,
  });
  const isLeader = () => !client || client.seat === room?.leader;

  function show(next) {
    clearTimeout(refreshTimer);
    if (page === 'discovery' && next !== page) {
      searchTicket++;
      native && native.stopDiscovery?.().catch(() => {});
    }
    if (el('codeDialog').open) el('codeDialog').close();
    page = next;
    const info = PAGES[next];
    for (const [key, { panel }] of Object.entries(PAGES)) el(panel).hidden = key !== next;
    for (const id of [
      'rematchNotice',
      'rematch',
      'nextRound',
      'mainMenu',
      'matchStandings',
      'rankAgain',
    ])
      el(id).hidden = true;
    el('flowBack').hidden = next === 'home';
    document.querySelector('.flow-card').classList.toggle('lobby-view', next === 'lobby');
    document.body.dataset.menuPage = next;
    document.body.classList.remove('round-break');
    // A new page always opens at its top.
    document.querySelector('.flow-card').scrollTop = 0;
    el('overlay').scrollTop = 0;
    el('flowEyebrow').textContent = info.eyebrow ?? 'SMALL ARENAS. BIG TROUBLE.';
    el('resultTitle').textContent = info.title;
    el('resultText').textContent = info.text;
    if (next === 'nickname') setTimeout(() => el('nickname').focus(), 0);
    if (next === 'lobby' || next === 'map') mountPicker(next === 'lobby');
  }
  let matchRadio = false;
  function setMatchRadio(active) {
    if (active === matchRadio) return;
    matchRadio = active;
    native?.matchRadio?.({ active })?.catch(() => {});
  }
  function disconnect() {
    setMatchRadio(false);
    if (client) closing = client.leave().catch(() => {});
    client = null;
    room = null;
  }

  // A seat card: portrait, name and role. Cards are not buttons; only the team
  // and leader actions inside them are.
  function slotRow(slot, seat, leader, editable) {
    const filled = occupied(slot),
      bot = slot.kind === 'bot';
    const row = document.createElement('div');
    row.className = `lobby-slot ${filled ? 'occupied' : 'empty'}${bot ? ' bot' : ''}`;
    row.dataset.seat = seat;
    row.style.setProperty('--slot-color', SLOT_COLORS[seat]);
    const figure = document.createElement('div');
    figure.className = 'slot-figure';
    if (filled) figure.append(portrait(seat));
    if (seat === leader) {
      const mark = document.createElement('span');
      mark.className = 'leader-crown';
      mark.setAttribute('aria-label', 'Lobby leader');
      mark.title = 'Lobby leader';
      mark.innerHTML = CROWN;
      figure.append(mark);
    }
    if (bot) {
      const mark = document.createElement('span');
      mark.className = 'bot-mark';
      mark.innerHTML = ROBOT;
      figure.append(mark);
    }
    const name = document.createElement('strong');
    name.textContent = bot
      ? `Bot ${seat}`
      : filled
        ? slot.name || nickname
        : client
          ? 'Waiting…'
          : 'Open seat';
    const role = document.createElement('small');
    role.className = 'slot-role';
    role.textContent = !filled
      ? client
        ? 'Players join here'
        : 'Add a bot to fill'
      : bot
        ? `BOT · ${setup.skill}%`
        : seat === (client?.seat ?? 0)
          ? 'YOU'
          : 'PLAYER';
    const link = !bot && filled && client?.linkLabel?.(seat);
    if (link) {
      role.append(' · ');
      role.insertAdjacentHTML('beforeend', signalBars(link));
      role.append(link);
    }
    row.append(figure, name, role);
    const action = (className, text, onclick) => {
      const button = document.createElement('button');
      button.className = className;
      button.textContent = text;
      button.disabled = !editable;
      button.onclick = onclick;
      row.append(button);
      return button;
    };
    const own = client?.seat ?? 0;
    if (
      setup.mode === 'teams' &&
      seat !== own &&
      !room?.swap &&
      (!filled || slot.team !== slots[own].team)
    ) {
      const choose = action(
        'team-button',
        !filled ? 'Sit here' : bot ? 'Swap seats' : 'Request swap',
        () => chooseSeat('choose', seat),
      );
      choose.disabled = busy;
      choose.dataset.chair = seat;
    }
    if (client && slot.connected && seat !== leader && isLeader())
      action('leader-transfer', 'Make leader', () =>
        request(() => client.request('leader', { seat })),
      ).dataset.leader = seat;
    return row;
  }
  function render() {
    const count = slots.filter(occupied).length;
    const bots = slots.filter(s => s.kind === 'bot').length;
    const editable = isLeader() && !busy;
    el('lobbyCount').textContent = `${count} / 4 players`;
    el('showRoomCode').hidden = !native || !client?.address || count >= 4;
    el('hostingState').textContent = client ? 'LAN on' : 'LAN off';
    el('lobbyBadge').setAttribute('aria-checked', String(!!client));
    el('lobbyBadge').title = client ? 'LAN hosting on' : 'LAN hosting off';
    el('lobbyBadge').disabled =
      !editable || !capability?.lan || slots.filter(s => s.connected).length > 1;
    const leader = client ? room?.leader : 0;
    const rows = slots.map((s, i) => slotRow(s, i, leader, editable));
    if (setup.mode === 'teams') {
      el('lobbySlots').replaceChildren(
        ...['Mint', 'Amber'].map((name, team) => {
          const group = document.createElement('section'),
            title = document.createElement('strong');
          group.className = 'team-line';
          group.dataset.side = team;
          title.textContent = 'Team ' + name;
          group.append(
            title,
            ...initialChairs()
              .filter(c => chairTeam(c) === team)
              .map(c => rows[chairs.indexOf(c)]),
          );
          return group;
        }),
      );
    } else el('lobbySlots').replaceChildren(...rows);
    const swap = room?.swap,
      own = client?.seat ?? 0;
    const notice = el('swapNotice');
    notice.replaceChildren();
    notice.hidden = !swap || ![swap.from, swap.to].includes(own);
    if (!notice.hidden) {
      const incoming = own === swap.to,
        message = document.createElement('span');
      message.textContent = incoming
        ? slots[swap.from].name + ' wants to swap seats.'
        : 'Swap requested.';
      notice.append(message);
      for (const act of incoming ? ['accept', 'decline'] : ['cancel']) {
        const button = document.createElement('button');
        button.textContent = act[0].toUpperCase() + act.slice(1);
        button.dataset.swap = act;
        button.disabled = busy;
        button.onclick = () => chooseSeat(act);
        notice.append(button);
      }
    }
    el('botCount').textContent = bots;
    el('botMinus').disabled = !editable || bots === 0;
    el('botPlus').disabled = !editable || count === 4;
    el('botControls').hidden = !isLeader() && bots === 0;
    el('skillControls').hidden = bots === 0;
    el('botSkill').disabled = !editable;
    el('botSkill').value = setup.skill;
    el('skillLabel').textContent = `${setup.skill}% · ${skillName(setup.skill)}`;
    document.querySelectorAll('[data-mode]').forEach(b => {
      b.disabled = !editable;
      b.setAttribute('aria-pressed', String(b.dataset.mode === setup.mode));
    });
    const config = lobbyConfig(slots, setup.mode, setup.arena);
    el('launchMatch').disabled = !!config.error || !editable;
    // Only the leader picks the arena and layout.
    el('arenaPicker').classList.toggle('locked', !isLeader());
    el('arenaLocked').hidden = isLeader();
    el('arenaTrack').closest('.arena-carousel').inert = !editable;
    el('layoutChoice').inert = !editable;
    paintLayout();
    el('lobbyHint').textContent = client?.unreachable
      ? 'Host unreachable. Reconnecting to your seat…'
      : !isLeader()
        ? 'Waiting for the lobby leader to start.'
        : config.error ||
          (client
            ? count < 4
              ? 'Friends can find this lobby in Connect.'
              : 'Lobby full.'
            : setup.mode === 'teams'
              ? 'Choose a seat or swap with an opponent.'
              : 'Add bots to fill the lineup. Empty slots stay empty.');
  }
  function chooseSeat(action, target) {
    if (busy) return;
    if (client)
      return request(() => client.request('chairs', { action, target, revision: room.revision }));
    exchangeChairs(chairs, slots, 0, target);
    render();
  }
  // A lineup change is local offline; over LAN the leader sends it to the host.
  function changed() {
    render();
    if (client && isLeader())
      request(() =>
        client.request('configure', {
          slots,
          mode: setup.mode,
          skill: setup.skill,
          theme: setup.arena,
          layout: setup.layout,
        }),
      );
  }
  async function request(send) {
    busy = true;
    render();
    try {
      const owner = client;
      const next = (await send()).room;
      if (client === owner && owner) applyRoom(next);
    } catch (e) {
      busy = false;
      render();
      el('lobbyHint').textContent = e.message;
      return;
    }
    busy = false;
    render();
  }
  function applyRoom(next) {
    if (room && next.revision < room.revision) return;
    if (room?.phase !== next.phase || room?.revision !== next.revision)
      setMatchRadio(
        next.phase === 'game' && next.slots.filter(s => s?.kind === 'human').length > 1,
      );
    if (next.links && client instanceof LanClient) client.links = next.links;
    if (next.phase === 'game' && room?.phase === 'game' && room.revision === next.revision) {
      room = next;
      return onRemote(next, client);
    }
    room = next;
    client.leader = next.leader;
    chairs = [...next.chairs];
    slots = next.slots.map((s, seat) =>
      s
        ? {
            ...s,
            connected:
              s.kind === 'human' &&
              (next.phase !== 'lobby' ||
                seat === client.seat ||
                next.links?.[seat] !== 'Disconnected'),
          }
        : { kind: 'empty', team: chairTeam(chairs[seat]) },
    );
    setup.mode = next.mode;
    setup.skill = next.skill;
    if (next.phase === 'lobby') {
      setup.layout = next.layout;
      if (next.theme !== setup.arena) selectArena(next.theme, true);
    }
    if (next.phase === 'closed') return onDisconnect(next.closeReason || 'The host left the room.');
    if (next.phase === 'game') return onRemote(next, client);
    onWaiting();
    if (document.body.dataset.menuPage !== 'lobby') show('lobby');
    render();
  }

  function changeBots(amount) {
    if (!isLeader() || busy) return;
    const index =
      amount > 0
        ? slots.findIndex(s => s.kind === 'empty')
        : slots.findLastIndex(s => s.kind === 'bot');
    if (index < 0) return;
    slots[index] = { kind: amount > 0 ? 'bot' : 'empty', team: slots[index].team };
    changed();
  }
  el('botPlus').onclick = () => changeBots(1);
  el('botMinus').onclick = () => changeBots(-1);
  document.querySelectorAll('[data-mode]').forEach(
    b =>
      (b.onclick = () => {
        setup.mode = b.dataset.mode;
        changed();
      }),
  );
  // Live label while dragging; the lineup (and LAN room) updates on release.
  el('botSkill').oninput = () => {
    setup.skill = Number(el('botSkill').value);
    el('skillLabel').textContent = `${setup.skill}% · ${skillName(setup.skill)}`;
  };
  el('botSkill').onchange = changed;
  function paintLayout() {
    document
      .querySelectorAll('[data-layout]')
      .forEach(b =>
        b.setAttribute('aria-checked', String(Number(b.dataset.layout) === setup.layout)),
      );
  }
  document.querySelectorAll('[data-layout]').forEach(
    button =>
      (button.onclick = () => {
        if (page === 'lobby' && (!isLeader() || busy)) return;
        setup.layout = Number(button.dataset.layout);
        paintLayout();
        if (page === 'lobby') changed();
      }),
  );

  // The nickname is asked once (first launch) and changed from Settings; the
  // nickname page then returns to where it was opened from.
  let namePurpose = 'first';
  function askName(purpose) {
    namePurpose = purpose;
    el('enterLobby').textContent = purpose === 'rename' ? 'Save' : 'Continue';
    el('nickname').value = nickname || randomNickname();
    show('nickname');
    el('flowBack').hidden = purpose === 'first';
  }
  function ask(nextRoute) {
    joinTicket++;
    route = nextRoute;
    el('launchMatch').textContent = 'Start match';
    if (nickname) enter();
    else askName('enter');
  }
  async function hostInfo() {
    if (native) return { lan: true };
    try {
      const r = await fetch('/api/info', { signal: AbortSignal.timeout(2000) });
      if (r.ok) return await r.json();
    } catch {}
    return null;
  }
  if (native)
    document.addEventListener('visibilitychange', () => {
      if (page !== 'discovery') return;
      if (document.hidden) {
        clearTimeout(refreshTimer);
        searchTicket++;
        native.stopDiscovery?.().catch(() => {});
      } else discover();
    });
  async function discover() {
    const ticket = ++searchTicket;
    el('refreshServers').disabled = true;
    clearTimeout(refreshTimer);
    const buttons = [];
    try {
      const { servers } = native
        ? await native.discover()
        : await (async () => {
            const r = await fetch('/api/discover', { signal: AbortSignal.timeout(4000) });
            if (!r.ok) throw Error();
            return r.json();
          })();
      if (ticket !== searchTicket || page !== 'discovery') return;
      for (const server of servers) {
        const button = document.createElement('button');
        button.className = 'server-card secondary';
        const name = document.createElement('strong');
        name.textContent = server.name;
        const details = document.createElement('small');
        details.textContent = `${server.players} / 4 players · ${server.mode === 'teams' ? 'Team battle' : 'Free for all'}`;
        button.append(name, details);
        button.onclick = () => joinAddress(server.url, server.version ?? null);
        buttons.push(button);
      }
      el('serverList').replaceChildren(...buttons);
      el('discoveryStatus').textContent = servers.length
        ? 'Choose a lobby to join.'
        : native
          ? 'No open lobbies yet. Check LAN is on and a seat is free, or join by room code.'
          : 'Looking on this Wi-Fi. Ask your friend to create a lobby with LAN on.';
    } catch (error) {
      if (ticket === searchTicket) {
        el('serverList').replaceChildren();
        el('discoveryStatus').textContent =
          (native && error.message) ||
          'Search unavailable. Connect both devices to the same Wi-Fi.';
      }
    } finally {
      if (ticket === searchTicket && page === 'discovery') {
        el('refreshServers').disabled = false;
        refreshTimer = setTimeout(discover, 1500);
      }
    }
  }
  async function joinAddress(address, advertised) {
    try {
      const url = new URL(address.includes('://') ? address : `http://${address}`);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        throw Error();
      const ticket = searchTicket;
      let hostVersion = advertised;
      if (hostVersion === undefined) {
        const endpoint = url.origin + '/api/version';
        try {
          const http = native && window.Capacitor.Plugins.CapacitorHttp;
          const info = http
            ? (await http.get({ url: endpoint, connectTimeout: 2500, readTimeout: 2500 })).data
            : await (
                await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
              ).json();
          hostVersion = info?.version;
        } catch {
          throw Error(
            'Cannot verify this lobby. Check the address and make sure the host has updated.',
          );
        }
      }
      if (ticket !== searchTicket || page !== 'discovery') return;
      const problem = mismatch(hostVersion);
      if (problem) throw Error(problem);
      if (native) {
        clearTimeout(refreshTimer);
        peer = { endpoint: url.origin, native };
        return ask('connect');
      }
      if (url.origin === location.origin) return ask('connect');
      // Another host serves its own copy of the game; continue there.
      url.pathname = '/';
      url.search = 'joinVersion=' + encodeURIComponent(VERSION);
      location.assign(url.href);
    } catch (e) {
      el('discoveryStatus').textContent =
        e.message && !(e instanceof TypeError)
          ? e.message
          : 'Enter a valid lobby address, such as 192.168.1.20:18810.';
    }
  }

  el('playMenu').onclick = () => show('play');
  el('menuSettings').onclick = () => show('settings');
  el('openTutorial').onclick = () => show('tutorial');
  el('tutorialDone').onclick = () => show('home');
  el('offlinePlay').onclick = () => ask('offline');
  el('createLobby').onclick = () => ask('host');
  // Sandbox goes straight to the arena; the human plays alone.
  el('sandboxPlay').onclick = () => {
    ++joinTicket;
    route = 'sandbox';
    // These controls are shared with the lobby, where a solo slot or guest seat locks them.
    el('launchMatch').disabled = false;
    el('arenaPicker').classList.remove('locked');
    el('arenaLocked').hidden = true;
    el('arenaTrack').closest('.arena-carousel').inert = false;
    el('layoutChoice').inert = false;
    paintLayout();
    el('launchMatch').textContent = 'Start sandbox';
    show('map');
  };
  el('connectPlay').onclick = () => {
    ++joinTicket;
    el('codeEntry').open = false;
    el('codeError').textContent = '';
    el('serverList').replaceChildren();
    el('discoveryStatus').textContent = 'Looking for nearby lobbies…';
    show('discovery');
    discover();
  };
  el('refreshServers').onclick = discover;
  el('connectAddressForm').onsubmit = e => {
    e.preventDefault();
    joinAddress(el('connectAddress').value.trim());
  };
  el('nickname').oninput = () => el('nickname').setCustomValidity('');
  el('randomName').onclick = () => {
    el('nickname').value = randomNickname();
    el('nickname').setCustomValidity('');
  };
  el('nicknameForm').onsubmit = async e => {
    e.preventDefault();
    const name = el('nickname').value.trim();
    if (!name) {
      el('nickname').setCustomValidity('Enter a nickname.');
      el('nickname').reportValidity();
      return;
    }
    nickname = name;
    try {
      localStorage.setItem(NICKNAME_KEY, name);
    } catch {}
    onName(name);
    el('currentName').textContent = name;
    if (namePurpose === 'first') show('tutorial');
    else if (namePurpose === 'rename') show('settings');
    else enter();
  };
  el('renameButton').onclick = () => askName('rename');
  async function connectClient(ticket) {
    await closing;
    const pending =
      route !== 'connect' && native
        ? new (await import('./phone-host.mjs')).PhoneHost(native)
        : new LanClient(route === 'connect' ? peer : null);
    pending.onRoom = next => {
      if (!busy && ticket === joinTicket && client === pending) applyRoom(next);
    };
    pending.onLink = () => {
      if (page === 'lobby' && client === pending) render();
    };
    pending.onError = message => {
      if (ticket === joinTicket && client === pending) onDisconnect(message);
    };
    return pending;
  }

  // Closing under the room lock prevents silently dropping a guest who joined
  // between the last snapshot and the creator choosing bots-only play.
  async function goOffline() {
    const previous = client;
    await previous.request('offline');
    await previous.close();
    if (client !== previous) return false;
    const own = previous.seat;
    [chairs[0], chairs[own]] = [chairs[own], chairs[0]];
    [slots[0], slots[own]] = [slots[own], slots[0]];
    slots[0] = { kind: 'host', team: slots[0].team };
    slots = slots.map(s => (s.kind === 'human' ? { kind: 'empty', team: s.team } : s));
    client = room = null;
    return true;
  }
  el('lobbyBadge').onclick = async () => {
    if (busy || !isLeader() || !capability?.lan) return render();
    const ticket = joinTicket;
    let pending;
    let error;
    busy = true;
    render();
    try {
      if (client) await goOffline();
      else {
        pending = await connectClient(ticket);
        await pending.join(nickname, 'create');
        if (ticket !== joinTicket) return pending.leave();
        const configured = await pending.request('configure', {
          slots,
          chairs,
          theme: setup.arena,
          layout: setup.layout,
          mode: setup.mode,
          skill: setup.skill,
        });
        if (ticket !== joinTicket) return pending.leave();
        client = pending;
        applyRoom(configured.room);
      }
    } catch (e) {
      await pending?.leave();
      error = e.message;
    } finally {
      busy = false;
      if (ticket === joinTicket) {
        render();
        if (error) el('lobbyHint').textContent = error;
      }
    }
  };
  // Enter the chosen route (host lobby, bot lobby or a LAN room) as `nickname`.
  async function enter() {
    const name = nickname;
    const ticket = ++joinTicket;
    el('enterLobby').disabled = true;
    let pending = null;
    try {
      // A host started from the LAN launcher opens a LAN room automatically.
      if (route === 'host' || route === 'offline') capability = await hostInfo();
      if (ticket !== joinTicket) return;
      if (route === 'connect' || (route === 'host' && capability?.lan)) {
        pending = await connectClient(ticket);
        const joined = await pending.join(name, route === 'host' ? 'create' : 'join');
        if (ticket !== joinTicket) return pending.leave();
        client = pending;
        room = null;
        return applyRoom(joined);
      }
      openLocal(route === 'offline' ? (setup.mode === 'teams' ? 3 : 1) : 0);
      if (route === 'host')
        el('lobbyHint').textContent =
          'Offline lobby. To host on Wi-Fi, use the Android app or the LAN launcher.';
    } catch (error) {
      await pending?.leave();
      if (client === pending) client = null;
      if (ticket === joinTicket) {
        if (native && route === 'host') {
          openLocal();
          el('lobbyHint').textContent = error.message + ' Playing offline.';
        } else {
          el('resultText').textContent = error.message;
          if (page === 'discovery') {
            el('discoveryStatus').textContent = error.message;
            if (peer?.byCode) el('codeError').textContent = error.message;
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(discover, 3500);
          }
        }
      }
    } finally {
      if (ticket === joinTicket) el('enterLobby').disabled = false;
    }
  }
  function openLocal(botCount = 0) {
    chairs = initialChairs();
    slots = chairs.map((chair, i) => ({
      kind: i === 0 ? 'host' : i <= botCount ? 'bot' : 'empty',
      team: chairTeam(chair),
    }));
    render();
    show('lobby');
  }

  el('launchMatch').onclick = async () => {
    if (busy) return;
    if (route === 'sandbox')
      return onLaunch({
        sandbox: true,
        theme: setup.arena,
        layout: setup.layout,
        skill: setup.skill,
        names: [nickname || 'You', 'Bot 1', 'Bot 2', 'Bot 3'],
      });
    const config = lobbyConfig(slots, setup.mode, setup.arena);
    if (config.error) return render();
    const match = {
      ...config,
      layout: setup.layout,
      skill: setup.skill,
    };
    if (client && slots.some((slot, seat) => seat !== client.seat && slot.connected)) {
      el('launchMatch').disabled = true;
      try {
        await client.request('configure', {
          slots,
          mode: setup.mode,
          skill: setup.skill,
          theme: setup.arena,
          layout: setup.layout,
        });
        await client.request('start', match);
      } catch (e) {
        el('mapError').textContent = e.message;
        el('mapError').hidden = false;
      } finally {
        el('launchMatch').disabled = false;
      }
      return;
    }
    // Bots only: leave the advertised LAN room and play offline in WebAssembly.
    if (client) {
      busy = true;
      render();
      try {
        if (!(await goOffline())) return;
      } catch (e) {
        busy = false;
        render();
        el('lobbyHint').textContent = e.message;
        return;
      } finally {
        busy = false;
      }
    }
    const names = slots.map((s, i) =>
      s.kind === 'host' ? nickname : s.kind === 'bot' ? `Bot ${i}` : s.name,
    );
    onLaunch({ ...match, ...lobbyConfig(slots, setup.mode, setup.arena), names });
  };

  // One step back through the menus. Returns false at the main menu.
  function back() {
    if (el('codeDialog').open) {
      el('codeDialog').close();
      return true;
    }
    if (page === 'home') return false;
    joinTicket++;
    el('enterLobby').disabled = false;
    if (page === 'map')
      show('play'); // the Sandbox arena page
    else if (page === 'nickname' && namePurpose !== 'enter') {
      if (namePurpose === 'rename') show('settings');
      else return false; // the first-launch name has no page behind it
    } else if (['lobby', 'nickname', 'discovery'].includes(page)) {
      searchTicket++;
      disconnect();
      show('play');
    } else onHome();
    return true;
  }
  el('flowBack').onclick = back;

  return {
    back,
    rankedAgain: ranked.again,
    home: () => (nickname ? show('home') : askName('first')),
    connectHere: source => {
      const problem = mismatch(VERSION, source ?? '0');
      if (!problem) return ask('connect');
      show('discovery');
      el('discoveryStatus').textContent = problem;
    },
    leave() {
      ranked.exit();
      joinTicket++;
      searchTicket++;
      disconnect();
    },
    returnToLobby() {
      render();
      show('lobby');
    },
    showResult() {
      document.querySelector('.flow-card').classList.remove('lobby-view');
      for (const { panel } of Object.values(PAGES)) el(panel).hidden = true;
      el('flowBack').hidden = true;
      document.body.dataset.menuPage = 'result';
      document.querySelector('.flow-card').scrollTop = 0;
    },
    get atHome() {
      return page === 'home';
    },
  };
}
