import { LanClient } from './network.mjs';
export const ARENAS = [
  {
    id: 'volcano',
    name: 'Volcano',
    description: 'Stay clear of lava. At 1:40, fractures begin swallowing the island.',
    hazard: 'GROUND UNSTABLE',
    message: 'The volcano is breaking apart!',
  },
  {
    id: 'jungle',
    name: 'Wildgrove',
    description:
      'Enter the central temple to hide. Twelve stone gates open and close: watch their warning glow. Leaf plates hold gates open. At 1:40, flying swarms emerge from the central temple and hunt players.',
    hazard: 'ANCIENT TRAP',
    message: 'The temple has released hunting swarms!',
  },
  {
    id: 'ice',
    name: 'Frostfall',
    description:
      'Release movement early: ice keeps you sliding. Fire weakens ice three times; the fourth separate exposure breaks it. Stay moving: five seconds of stillness freezes you. Keep moving to break free; stopping heals the shell; ice shields one explosion. Wind pushes you, and an avalanche sweeps the iceberg after 1:40.',
    hazard: 'AVALANCHE',
    message: 'Wind is rising—watch its direction!',
  },
  {
    id: 'lab',
    name: 'Lab',
    description:
      'Full-width conveyors carry scientists and chemical bombs. Paired edge portals lead to the opposite side. At 1:40, the containment core becomes a black hole. Nearby tiles spiral into it first; the entire lab is swallowed by 2:40.',
    hazard: 'CONTAINMENT LOST',
    message: 'The core has become a black hole!',
  },
];
export function lobbyConfig(slots, mode, theme) {
  const occupied = slots.map((s, i) => s.kind === 'host' || s.kind === 'bot' || s.connected);
  const count = occupied.filter(Boolean).length;
  if (count < 2) return { error: 'Add a bot to start. A match needs at least two participants.' };
  if (
    mode === 'teams' &&
    (count !== 4 || slots.filter((s, i) => occupied[i] && s.team === 0).length !== 2)
  )
    return { error: 'Teams need four participants: two on each side.' };
  return {
    theme,
    activeMask: occupied.reduce((m, v, i) => m | (v ? 1 << i : 0), 0),
    botMask: slots.reduce((m, s, i) => m | (s.kind === 'bot' ? 1 << i : 0), 0),
    teamMask: mode === 'teams' ? slots.reduce((m, s, i) => m | (s.team === 1 ? 1 << i : 0), 0) : -1,
  };
}
export function installLobby({ onLaunch, onHome, onName, onRemote, onDisconnect, onWaiting }) {
  const el = id => document.getElementById(id);
  let page = 'home',
    nickname = '',
    networkWanted = false,
    client = null,
    remoteRoom = null;
  let slots = [],
    busy = false,
    playKind = 'host',
    capability = null,
    searching = 0,
    joining = 0;
  const owns = () => !client || client.seat === remoteRoom?.leader;
  const panels = {
    home: 'homePanel',
    play: 'playPanel',
    menuSettings: 'menuSettingsPanel',
    discovery: 'discoveryPanel',
    nickname: 'nicknamePanel',
    online: 'onlinePanel',
    lobby: 'lobbyPanel',
    map: 'mapPanel',
  };
  function show(next) {
    page = next;
    document.querySelector('.flow-card').classList.toggle('lobby-view', page === 'lobby');
    for (const [key, id] of Object.entries(panels)) el(id).hidden = key !== page;
    el('hostPlay').hidden = page !== 'play';
    el('next').hidden = true;
    el('multiplayer').hidden = true;
    el('lanPlay').hidden = true;
    document.body.dataset.menuPage = page;
    el('flowBack').hidden = page === 'home';
    el('mainMenu').hidden = true;
    el('next').disabled = false;
    el('resultTitle').textContent = {
      home: 'Blastirmish',
      play: 'Choose your adventure',
      menuSettings: 'Settings',
      discovery: 'Find your friends',
      nickname: 'Who’s playing?',
      online: 'Play together',
      lobby: 'Your lobby',
      map: 'Choose your arena',
    }[page];
    el('resultText').textContent = {
      home: 'Outsmart your rivals—and the arena.',
      play: 'Same rules. Your choice of rivals.',
      menuSettings: 'Make yourself comfortable.',
      discovery: 'Join a lobby on the same Wi-Fi or local network.',
      nickname: 'Pick a nickname and jump in.',
      online: 'Find a match or create a room.',
      lobby: 'Set your lineup before the match.',
      map: 'Same arena. Every round. Make it count.',
    }[page];
    el('flowEyebrow').textContent =
      page === 'lobby' ? 'BUILD YOUR LINEUP' : 'SMALL ARENAS. BIG TROUBLE.';
    if (page === 'nickname') setTimeout(() => el('nickname').focus(), 0);
  }
  const crown =
    '<svg viewBox="0 0 32 24" aria-hidden="true"><path d="M3 5l7 5 6-9 6 9 7-5-3 15H6Z" fill="#ffd46d"/><path d="M7 23h18" stroke="#fff1bd" stroke-width="2"/></svg>';
  function render() {
    const count = slots.filter(s => s.kind === 'host' || s.kind === 'bot' || s.connected).length;
    const bots = slots.filter(s => s.kind === 'bot').length;
    const editable = owns() && !busy,
      leader = client ? remoteRoom?.leader : 0;
    el('lobbyCount').textContent = `${count} / 4 players`;
    el('lobbyBadge').textContent = client
      ? 'LAN LOBBY'
      : playKind === 'bots'
        ? 'OFFLINE · VS BOTS'
        : 'OFFLINE LOBBY';
    el('hostAddress').hidden = !client || !owns();
    el('hostAddress').textContent = client
      ? `Invite friends: ${capability?.addresses?.[0] || location.origin}`
      : '';
    const teamMode = el('gameMode').value === 'teams';
    el('lobbySlots').replaceChildren();
    slots.forEach((slot, i) => {
      const occupied = slot.kind === 'host' || slot.kind === 'bot' || slot.connected;
      const row = document.createElement('div');
      row.className = 'lobby-slot ' + (occupied ? 'occupied' : 'empty');
      row.dataset.seat = i;
      row.style.setProperty('--slot-color', ['#5dd9c0', '#f4b565', '#b497f5', '#ee879f'][i]);
      const head = document.createElement('div');
      head.className = 'slot-heading';
      const number = document.createElement('span');
      number.className = 'slot-number';
      number.textContent = i + 1;
      head.append(number);
      if (i === leader) {
        const mark = document.createElement('span');
        mark.className = 'leader-crown';
        mark.setAttribute('aria-label', 'Lobby leader');
        mark.title = 'Lobby leader';
        mark.innerHTML = crown;
        head.append(mark);
      }
      row.append(head);
      const name = document.createElement('strong');
      name.textContent =
        slot.kind === 'bot' ? 'Bot' : slot.name || (slot.kind === 'host' ? nickname : 'Empty slot');
      row.append(name);
      const badge = document.createElement('small');
      badge.textContent = !occupied
        ? client
          ? 'Waiting for player'
          : 'Available'
        : slot.kind === 'bot'
          ? 'BOT'
          : i === (client?.seat ?? 0)
            ? 'YOU'
            : 'CONNECTED';
      row.append(badge);
      if (teamMode && occupied) {
        const team = document.createElement('button');
        team.className = 'team-button';
        team.dataset.team = i;
        team.textContent = slot.team === 0 ? 'Team Mint' : 'Team Amber';
        team.disabled = !editable;
        team.onclick = () => {
          slot.team = 1 - slot.team;
          render();
          publish();
        };
        row.append(team);
      }
      if (client && slot.connected && i !== leader && owns()) {
        const button = document.createElement('button');
        button.className = 'leader-transfer';
        button.dataset.leader = i;
        button.textContent = 'Make leader';
        button.disabled = !editable;
        button.onclick = async () => {
          busy = true;
          render();
          try {
            const reply = await client.request('leader', { seat: i });
            applyRoom(reply.room);
          } catch (e) {
            el('lobbyHint').textContent = e.message;
          } finally {
            busy = false;
            render();
          }
        };
        row.append(button);
      }
      el('lobbySlots').append(row);
    });
    el('botCount').textContent = bots;
    el('botMinus').disabled = !editable || bots === 0;
    el('botPlus').disabled = !editable || count === 4;
    el('botControls').hidden = !owns() && bots === 0;
    el('difficultyControls').hidden = bots === 0;
    document.querySelectorAll('[data-mode]').forEach(b => {
      b.disabled = !editable;
      b.setAttribute('aria-pressed', String(b.dataset.mode === el('gameMode').value));
    });
    document.querySelectorAll('[data-difficulty]').forEach(b => {
      b.disabled = !editable;
      b.setAttribute('aria-pressed', String(b.dataset.difficulty === el('botDifficulty').value));
    });
    const config = lobbyConfig(slots, el('gameMode').value, Number(el('arenaChoice').value));
    el('chooseMap').disabled = !!config.error || !editable;
    el('lobbyHint').textContent = !owns()
      ? 'Waiting for the lobby leader to start.'
      : config.error ||
        (client
          ? 'Players join automatically through this LAN address.'
          : teamMode
            ? 'Two per team. Use the team buttons to balance your lineup.'
            : 'Add bots to fill the lineup. Empty slots stay empty.');
  }
  function changeBots(amount) {
    if (!owns() || busy) return;
    const index =
      amount > 0
        ? slots.findIndex(s => s.kind === 'empty')
        : slots.findLastIndex(s => s.kind === 'bot');
    if (index < 0) return;
    slots[index] = { kind: amount > 0 ? 'bot' : 'empty', team: slots[index].team };
    render();
    publish();
  }
  el('botPlus').onclick = () => changeBots(1);
  el('botMinus').onclick = () => changeBots(-1);
  document.querySelectorAll('[data-mode]').forEach(
    b =>
      (b.onclick = () => {
        el('gameMode').value = b.dataset.mode;
        render();
        publish();
      }),
  );
  document.querySelectorAll('[data-difficulty]').forEach(
    b =>
      (b.onclick = () => {
        el('botDifficulty').value = b.dataset.difficulty;
        render();
        publish();
      }),
  );
  function ask(lan = false) {
    joining++;
    el('enterLobby').disabled = false;
    networkWanted = lan;
    show('nickname');
  }
  async function info() {
    try {
      const r = await fetch('/api/info', { signal: AbortSignal.timeout(2000) });
      if (r.ok) return await r.json();
    } catch {}
    return null;
  }
  async function discover() {
    const ticket = ++searching;
    el('refreshServers').disabled = true;
    el('serverList').replaceChildren();
    el('discoveryStatus').textContent = 'Looking for nearby lobbies…';
    try {
      const r = await fetch('/api/discover', { signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (ticket !== searching || page !== 'discovery') return;
      for (const server of data.servers) {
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
      el('discoveryStatus').textContent = data.servers.length
        ? 'Choose a lobby to join.'
        : 'No open lobbies found. Ask your friend to create a host lobby, then refresh.';
    } catch {
      if (ticket === searching)
        el('discoveryStatus').textContent =
          'Automatic search needs the desktop LAN launcher. You can still join using your friend’s lobby address.';
    } finally {
      if (ticket === searching) el('refreshServers').disabled = false;
    }
  }
  function joinAddress(address) {
    try {
      const url = new URL(address.includes('://') ? address : `http://${address}`);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
        throw Error();
      if (url.origin === location.origin) {
        playKind = 'connect';
        ask(true);
      } else {
        url.pathname = '/';
        url.search = 'connect=1';
        location.assign(url.href);
      }
    } catch {
      el('discoveryStatus').textContent =
        'Enter a valid lobby address, such as 192.168.1.20:18810.';
    }
  }
  el('playMenu').onclick = () => show('play');
  el('menuSettings').onclick = () => show('menuSettings');
  el('connectPlay').onclick = () => {
    show('discovery');
    discover();
  };
  el('refreshServers').onclick = discover;
  el('connectAddressForm').onsubmit = e => {
    e.preventDefault();
    joinAddress(el('connectAddress').value.trim());
  };
  el('botPlay').onclick = () => {
    playKind = 'bots';
    ask();
  };
  async function publish() {
    if (client && owns()) {
      busy = true;
      render();
      try {
        const reply = await client.request('configure', {
          slots,
          mode: el('gameMode').value,
          level: Number(el('botDifficulty').value),
        });
        applyRoom(reply.room);
      } catch (e) {
        el('lobbyHint').textContent = e.message;
      } finally {
        busy = false;
        render();
      }
    }
  }
  function applyRoom(room) {
    if (remoteRoom && room.revision < remoteRoom.revision) return;
    remoteRoom = room;
    client.leader = room.leader;
    slots = room.slots.map((s, i) =>
      s
        ? { ...s, connected: s.kind === 'human' }
        : { kind: 'empty', team: i === 0 || i === 3 ? 0 : 1 },
    );
    el('gameMode').value = room.mode;
    el('botDifficulty').value = String(room.level);
    if (room.phase === 'closed') {
      onDisconnect('The host left the room.');
      return;
    }
    if (room.phase === 'game') {
      onRemote(room, client);
      return;
    }
    onWaiting();
    if (page !== 'map' || !owns()) show('lobby');
    render();
  }
  el('lanPlay').onclick = () => {
    playKind = 'connect';
    ask(true);
  };
  el('hostPlay').onclick = () => {
    playKind = 'host';
    ask();
  };
  el('multiplayer').onclick = () => show('online');
  el('onlineHost').onclick = () => ask();
  el('nicknameForm').onsubmit = async e => {
    e.preventDefault();
    nickname = el('nickname').value.trim();
    if (!nickname) {
      el('nickname').setCustomValidity('Enter a nickname.');
      el('nickname').reportValidity();
      return;
    }
    el('nickname').setCustomValidity('');
    onName(nickname);
    const ticket = ++joining;
    el('enterLobby').disabled = true;
    let pending = null;
    try {
      if (playKind === 'host') {
        capability = await info();
        if (ticket !== joining) return;
        networkWanted = !!capability?.lan;
      }
      if (networkWanted) {
        pending = new LanClient();
        pending.onRoom = room => {
          if (ticket === joining && client === pending) applyRoom(room);
        };
        pending.onError = message => {
          if (ticket === joining && client === pending) onDisconnect(message);
        };
        client = pending;
        remoteRoom = null;
        const room = await pending.join(nickname);
        if (ticket !== joining) {
          pending.leave();
          return;
        }
        applyRoom(room);
        return;
      }
      slots = [
        { kind: 'host', team: 0 },
        ...Array.from({ length: 3 }, (_, i) => ({
          kind: playKind === 'bots' ? 'bot' : 'empty',
          team: i === 2 ? 0 : 1,
        })),
      ];
      render();
      show('lobby');
    } catch (e) {
      pending?.leave();
      if (client === pending) client = null;
      if (ticket === joining) el('resultText').textContent = e.message;
    } finally {
      if (ticket === joining) el('enterLobby').disabled = false;
    }
  };
  el('nickname').oninput = () => el('nickname').setCustomValidity('');
  el('gameMode').onchange = () => {
    render();
    publish();
  };
  el('chooseMap').onclick = () => {
    render();
    if (!el('chooseMap').disabled) show('map');
  };
  el('launchMatch').onclick = () => {
    const config = lobbyConfig(slots, el('gameMode').value, Number(el('arenaChoice').value));
    if (config.error) {
      render();
      show('lobby');
      return;
    }
    config.gemTrial = config.theme === 1 && el('gemTrial').checked;
    if (client && slots.filter(s => s.connected).length > 1) {
      awaitStart(config);
      return;
    }
    if (client) {
      client.leave();
      client = null;
      remoteRoom = null;
    }
    onLaunch({
      ...config,
      names: slots.map((s, i) =>
        s.kind === 'host' ? nickname : s.kind === 'bot' ? `Bot ${i}` : s.name,
      ),
    });
  };
  async function awaitStart(config) {
    el('launchMatch').disabled = true;
    try {
      await publish();
      await client.request('start', {
        theme: config.theme,
        layout: Number(el('mapChoice').value),
        level: Number(el('botDifficulty').value),
        gemTrial: config.gemTrial,
      });
    } catch (e) {
      el('arenaDescription').textContent = e.message;
    } finally {
      el('launchMatch').disabled = false;
    }
  }
  el('flowBack').onclick = () => {
    joining++;
    el('enterLobby').disabled = false;
    if (page === 'map') {
      show('lobby');
      render();
    } else if (page === 'lobby') {
      client?.leave();
      client = null;
      show('play');
    } else if (['nickname', 'discovery'].includes(page)) {
      searching++;
      client?.leave();
      client = null;
      remoteRoom = null;
      show('play');
    } else onHome();
  };
  document.querySelectorAll('[data-arena]').forEach(
    button =>
      (button.onclick = () => {
        el('arenaChoice').value = button.dataset.arena;
        document.querySelectorAll('[data-arena]').forEach(b => {
          b.classList.toggle('selected', b === button);
          b.setAttribute('aria-pressed', String(b === button));
        });
        el('arenaDescription').textContent = ARENAS[Number(button.dataset.arena)].description;
        el('gemTrialOption').hidden = button.dataset.arena !== '1';
      }),
  );
  return {
    leave: () => {
      joining++;
      searching++;
      client?.leave();
      client = null;
      remoteRoom = null;
    },
    returnToLobby: () => {
      render();
      show('lobby');
    },
    home: () => show('home'),
    result: () => {
      document.body.dataset.menuPage = 'result';
      for (const id of Object.values(panels)) el(id).hidden = true;
      for (const id of ['hostPlay', 'multiplayer', 'flowBack', 'lanPlay']) el(id).hidden = true;
      el('next').hidden = false;
      el('mainMenu').hidden = false;
    },
  };
}
