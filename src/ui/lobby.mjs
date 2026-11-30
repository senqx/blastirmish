import { LanClient } from './network.mjs';
import { explorer } from './visuals.mjs';

export const ARENAS = [
  {
    id: 'volcano',
    name: 'Volcano',
    description: 'Stay clear of lava. At 1:20, fractures begin swallowing the island.',
    hazard: 'GROUND UNSTABLE',
    message: 'The volcano is breaking apart!',
  },
  {
    id: 'jungle',
    name: 'Wildgrove',
    description:
      'A temple maze with four open entrances. One-way gates in the outer corridors open only from one side, which changes every round, so read the arrows. Spikes rise from the floor after a warning rumble. At 1:20, poison water pours out of the temple and spreads through open corridors; closed gates hold it back.',
    hazard: 'TEMPLE FLOOD',
    message: 'Poison water is pouring out of the temple!',
  },
  {
    id: 'ice',
    name: 'Frostfall',
    description:
      'Release movement early: ice keeps you sliding. Fire weakens ice three times; the fourth separate exposure breaks it. Stay moving: five seconds of stillness freezes you. Keep moving to break free; stopping heals the shell; ice shields one explosion. At 1:20 an avalanche sweeps the iceberg from an announced side.',
    hazard: 'AVALANCHE',
    message: 'An avalanche is coming—watch its direction!',
  },
  {
    id: 'lab',
    name: 'Lab',
    description:
      'Full-width conveyors carry scientists and chemical bombs. Paired edge portals lead to the opposite side. At 1:20, the containment core becomes a black hole. Nearby tiles spiral into it first; the entire lab is swallowed by 2:20.',
    hazard: 'CONTAINMENT LOST',
    message: 'The core has become a black hole!',
  },
  {
    id: 'classic',
    name: 'Classic',
    description:
      'Just stone pillars and brick blocks. At 1:20, walls drop one by one in a spiral from the edge toward the centre and crush anyone beneath them.',
    hazard: 'WALLS CLOSING IN',
    message: 'The arena is closing in!',
  },
  {
    id: 'desert',
    name: 'Dunes',
    description:
      'Sandstone pillars and clay jars under a hot sun. Every blast wakes a sandworm that bursts across three tiles a moment later. At 1:20, the giant worm starts eating the arena chunk by chunk. Rippling sand warns of both.',
    hazard: 'GIANT WORM',
    message: 'The giant worm is feeding!',
  },
];

const occupied = slot => slot.kind === 'host' || slot.kind === 'bot' || slot.connected;

export function lobbyConfig(slots, mode, theme) {
  const active = slots.map(occupied);
  const count = active.filter(Boolean).length;
  if (count < 2) return { error: 'Add a bot to start. A match needs at least two participants.' };
  if (
    mode === 'teams' &&
    (count !== 4 || slots.filter((s, i) => active[i] && s.team === 0).length !== 2)
  )
    return { error: 'Teams need four participants: two on each side.' };
  const mask = test => slots.reduce((m, s, i) => m | (test(s, i) ? 1 << i : 0), 0);
  return {
    theme,
    activeMask: mask((s, i) => active[i]),
    botMask: mask(s => s.kind === 'bot'),
    teamMask: mode === 'teams' ? mask(s => s.team === 1) : -1,
  };
}

const PAGES = {
  home: { panel: 'homePanel', title: 'Blastirmish', text: 'Outsmart your rivals—and the arena.' },
  play: {
    panel: 'playPanel',
    title: 'Choose your adventure',
    text: 'Same rules. Your choice of rivals.',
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
    title: 'Choose your arena',
    text: 'Same arena. Every round. Make it count.',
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
const defaultTeam = seat => (seat === 0 || seat === 3 ? 0 : 1);

// Menu pages, guest lobby and LAN room setup. The game module owns matches.
export function installLobby({ onLaunch, onHome, onName, onRemote, onDisconnect, onWaiting }) {
  const el = id => document.getElementById(id);
  const setup = { mode: 'ffa', skill: 60, arena: 0, layout: 0 };
  let page = 'home',
    route = 'host',
    client = null,
    room = null,
    slots = [],
    busy = false,
    capability = null,
    searchTicket = 0,
    joinTicket = 0,
    nickname = '';
  // Every description shares one grid cell, so the card keeps the height of the
  // longest one and switching arenas never resizes it.
  const descriptions = ARENAS.map(arena => {
    const entry = document.createElement('div');
    entry.append(Object.assign(document.createElement('p'), { textContent: arena.description }));
    return entry;
  });
  descriptions[1].append(el('gemTrialOption'));
  el('arenaDescription').replaceChildren(...descriptions);
  const showDescription = () => {
    descriptions.forEach((entry, i) => entry.classList.toggle('shown', i === setup.arena));
    el('mapError').hidden = true;
  };
  showDescription();
  try {
    nickname = localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {}
  el('currentName').textContent = nickname;
  const isLeader = () => !client || client.seat === room?.leader;

  function show(next) {
    page = next;
    const info = PAGES[next];
    for (const [key, { panel }] of Object.entries(PAGES)) el(panel).hidden = key !== next;
    for (const id of ['rematch', 'nextRound', 'toLobby', 'mainMenu']) el(id).hidden = true;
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
  }
  function disconnect() {
    client?.leave();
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
    if (setup.mode === 'teams' && filled)
      action('team-button', slot.team === 0 ? 'Team Mint' : 'Team Amber', () => {
        slot.team = 1 - slot.team;
        changed();
      }).dataset.team = seat;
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
    el('lobbyBadge').textContent = client
      ? 'LAN LOBBY'
      : route === 'bots'
        ? 'OFFLINE · VS BOTS'
        : 'OFFLINE LOBBY';
    el('hostAddress').hidden = !client || !isLeader();
    el('hostAddress').textContent = client
      ? `Invite friends: ${capability?.addresses?.[0] || location.origin}`
      : '';
    const leader = client ? room?.leader : 0;
    el('lobbySlots').replaceChildren(...slots.map((s, i) => slotRow(s, i, leader, editable)));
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
    el('chooseMap').disabled = !!config.error || !editable;
    el('lobbyHint').textContent = !isLeader()
      ? 'Waiting for the lobby leader to start.'
      : config.error ||
        (client
          ? 'Players join automatically through this LAN address.'
          : setup.mode === 'teams'
            ? 'Two per team. Use the team buttons to balance your lineup.'
            : 'Add bots to fill the lineup. Empty slots stay empty.');
  }
  // A lineup change is local offline; over LAN the leader sends it to the host.
  function changed() {
    render();
    if (client && isLeader())
      request(() => client.request('configure', { slots, mode: setup.mode, skill: setup.skill }));
  }
  async function request(send) {
    busy = true;
    render();
    try {
      applyRoom((await send()).room);
    } catch (e) {
      el('lobbyHint').textContent = e.message;
    } finally {
      busy = false;
      render();
    }
  }
  function applyRoom(next) {
    if (room && next.revision < room.revision) return;
    room = next;
    client.leader = next.leader;
    slots = next.slots.map((s, i) =>
      s ? { ...s, connected: s.kind === 'human' } : { kind: 'empty', team: defaultTeam(i) },
    );
    setup.mode = next.mode;
    setup.skill = next.skill;
    if (next.phase === 'closed') return onDisconnect('The host left the room.');
    if (next.phase === 'game') return onRemote(next, client);
    onWaiting();
    if (page !== 'map' || !isLeader()) show('lobby');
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
  // Layout: two large radio buttons instead of a system picker.
  document.querySelectorAll('[data-layout]').forEach(
    button =>
      (button.onclick = () => {
        setup.layout = Number(button.dataset.layout);
        document
          .querySelectorAll('[data-layout]')
          .forEach(b => b.setAttribute('aria-checked', String(b === button)));
      }),
  );
  document.querySelectorAll('[data-arena]').forEach(
    button =>
      (button.onclick = () => {
        setup.arena = Number(button.dataset.arena);
        document.querySelectorAll('[data-arena]').forEach(b => {
          b.classList.toggle('selected', b === button);
          b.setAttribute('aria-pressed', String(b === button));
        });
        showDescription();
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
    try {
      const r = await fetch('/api/info', { signal: AbortSignal.timeout(2000) });
      if (r.ok) return await r.json();
    } catch {}
    return null;
  }
  async function discover() {
    const ticket = ++searchTicket;
    el('refreshServers').disabled = true;
    el('serverList').replaceChildren();
    el('discoveryStatus').textContent = 'Looking for nearby lobbies…';
    try {
      const r = await fetch('/api/discover', { signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw Error();
      const { servers } = await r.json();
      if (ticket !== searchTicket || page !== 'discovery') return;
      for (const server of servers) {
        const button = document.createElement('button');
        button.className = 'server-card secondary';
        const name = document.createElement('strong');
        name.textContent = server.name;
        const details = document.createElement('small');
        details.textContent = `${server.players} / 4 players · ${server.mode === 'teams' ? 'Team battle' : 'Free for all'}`;
        button.append(name, details);
        button.onclick = () => joinAddress(server.url);
        el('serverList').append(button);
      }
      el('discoveryStatus').textContent = servers.length
        ? 'Choose a lobby to join.'
        : 'No open lobbies found. Ask your friend to create a host lobby, then refresh.';
    } catch {
      if (ticket === searchTicket)
        el('discoveryStatus').textContent =
          'Automatic search needs the desktop LAN launcher. You can still join using your friend’s lobby address.';
    } finally {
      if (ticket === searchTicket) el('refreshServers').disabled = false;
    }
  }
  function joinAddress(address) {
    try {
      const url = new URL(address.includes('://') ? address : `http://${address}`);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        throw Error();
      if (url.origin === location.origin) return ask('connect');
      // Another host serves its own copy of the game; continue there.
      url.pathname = '/';
      url.search = 'connect=1';
      location.assign(url.href);
    } catch {
      el('discoveryStatus').textContent =
        'Enter a valid lobby address, such as 192.168.1.20:18810.';
    }
  }

  el('playMenu').onclick = () => show('play');
  el('menuSettings').onclick = () => show('settings');
  el('hostPlay').onclick = () => ask('host');
  el('botPlay').onclick = () => ask('bots');
  // Sandbox goes straight to the arena; the human plays alone.
  el('sandboxPlay').onclick = () => {
    route = 'sandbox';
    el('launchMatch').textContent = 'Start sandbox';
    show('map');
  };
  el('connectPlay').onclick = () => {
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
    if (namePurpose === 'first') show('home');
    else if (namePurpose === 'rename') show('settings');
    else enter();
  };
  el('renameButton').onclick = () => askName('rename');
  // Enter the chosen route (host lobby, bot lobby or a LAN room) as `nickname`.
  async function enter() {
    const name = nickname;
    const ticket = ++joinTicket;
    el('enterLobby').disabled = true;
    let pending = null;
    try {
      // A host started from the LAN launcher opens a LAN room automatically.
      if (route === 'host') capability = await hostInfo();
      if (ticket !== joinTicket) return;
      if (route === 'connect' || (route === 'host' && capability?.lan)) {
        pending = new LanClient();
        pending.onRoom = next => {
          if (ticket === joinTicket && client === pending) applyRoom(next);
        };
        pending.onError = message => {
          if (ticket === joinTicket && client === pending) onDisconnect(message);
        };
        client = pending;
        room = null;
        const joined = await pending.join(name);
        if (ticket !== joinTicket) return pending.leave();
        return applyRoom(joined);
      }
      slots = [0, 1, 2, 3].map(i =>
        i === 0
          ? { kind: 'host', team: defaultTeam(i) }
          : { kind: route === 'bots' ? 'bot' : 'empty', team: defaultTeam(i) },
      );
      render();
      show('lobby');
    } catch (error) {
      pending?.leave();
      if (client === pending) client = null;
      if (ticket === joinTicket) el('resultText').textContent = error.message;
    } finally {
      if (ticket === joinTicket) el('enterLobby').disabled = false;
    }
  }

  el('chooseMap').onclick = () => {
    render();
    if (!el('chooseMap').disabled) show('map');
  };
  el('launchMatch').onclick = async () => {
    if (route === 'sandbox')
      return onLaunch({
        sandbox: true,
        theme: setup.arena,
        layout: setup.layout,
        skill: setup.skill,
        names: [nickname || 'You', 'Bot 1', 'Bot 2', 'Bot 3'],
      });
    const config = lobbyConfig(slots, setup.mode, setup.arena);
    if (config.error) {
      render();
      return show('lobby');
    }
    const match = {
      ...config,
      layout: setup.layout,
      skill: setup.skill,
      gemTrial: config.theme === 1 && el('gemTrial').checked,
    };
    if (client && slots.filter(s => s.connected).length > 1) {
      el('launchMatch').disabled = true;
      try {
        await client.request('configure', { slots, mode: setup.mode, skill: setup.skill });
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
    const names = slots.map((s, i) =>
      s.kind === 'host' ? nickname : s.kind === 'bot' ? `Bot ${i}` : s.name,
    );
    disconnect();
    onLaunch({ ...match, names });
  };

  // One step back through the menus. Returns false at the main menu.
  function back() {
    if (page === 'home') return false;
    joinTicket++;
    el('enterLobby').disabled = false;
    if (page === 'map' && route === 'sandbox') show('play');
    else if (page === 'map') {
      show('lobby');
      render();
    } else if (page === 'nickname' && namePurpose !== 'enter') {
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
    home: () => (nickname ? show('home') : askName('first')),
    connectHere: () => ask('connect'),
    leave() {
      joinTicket++;
      searchTicket++;
      disconnect();
    },
    returnToLobby() {
      render();
      show('lobby');
    },
    showResult() {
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
