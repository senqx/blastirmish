import { VERSION } from './version.mjs';
import { LanClient } from './network.mjs';

export function installRanked({ arenas, show, name, onGame, onExit }) {
  const el = id => document.getElementById(id);
  const cap = window.Capacitor;
  const identity = cap?.isNativePlatform?.() && cap.Plugins?.RankedIdentity;
  let origin,
    token,
    mode = 'ffa',
    current,
    timer,
    generation = 0,
    active = false;
  const message = text => {
    el('rankStatus').textContent = text;
  };
  async function api(path, data = {}) {
    const r = await fetch(origin + '/ranked/' + path, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(10000),
    });
    const result = await r.json();
    if (!r.ok) {
      if (r.status === 401) {
        token = null;
        el('rankProfile').hidden = true;
        el('rankOpen').textContent = 'Google Play Games · Sign in';
      }
      throw Error(result.error || 'Ranked service unavailable.');
    }
    return result;
  }
  function badge(p, rejoin = false) {
    el('rankProfile').textContent =
      name() +
      '  /  FFA · ' +
      Math.round(p.ffa.rating) +
      '   /   2v2 · ' +
      Math.round(p.teams.rating);
    el('rankProfile').hidden = false;
    el('rankOpen').textContent = rejoin ? 'Rejoin ranked match' : 'Play ranked';
    el('playMenu').querySelector('span').textContent = 'Casual play';
    el('playMenu').classList.replace('primary', 'secondary');
    el('rankOpen').classList.replace('secondary', 'primary');
  }
  async function auth(interactive) {
    const authReply = await identity.authorize({ interactive });
    if (!authReply.authenticated) return false;
    origin = new URL(authReply.origin).origin;
    if (!origin.startsWith('https://')) throw Error('Ranked needs a secure connection.');
    const session = await api('session', { version: VERSION, code: authReply.code });
    token = session.token;
    badge(session.profile, session.rejoin);
    return true;
  }
  function choose() {
    active = true;
    show('ranked');
    current = null;
    el('rankChoices').hidden = false;
    el('rankMaps').replaceChildren();
    el('rankRoster').textContent = '';
    message('Choose your queue. Four players · Big layout.');
  }
  let client;
  function render(s) {
    if (current?.phase === 'game' && s.phase === 'idle') {
      active = false;
      current = null;
      client = null;
      onExit('This ranked match has closed.');
      return;
    }
    current = s;
    if (s.phase === 'idle') {
      el('rankOpen').textContent = 'Play ranked';
      choose();
      return;
    }
    el('rankChoices').hidden = true;
    if (s.phase === 'game') {
      if (!client) {
        client = new LanClient();
        client.ranked = true;
        client.seat = s.seat;
        client.leader = -1;
        client.request = (path, data = {}) => api(path, { ...data, match: s.match });
        client.onError = () => {}; // State polling handles reconnects; never replay missed inputs.
      }
      client.waitingNextRound = s.waitingNextRound;
      client.delta = s.delta;
      client.kills = s.kills;
      client.departed = s.departed;
      mode = s.room.mode;
      onGame(s.room, client);
      return;
    }
    if (s.phase === 'queue') {
      el('rankMaps').replaceChildren();
      el('rankRoster').textContent = '';
      message(
        'Finding players · ' +
          (s.mode === 'ffa' ? 'Free-for-all' : '2v2') +
          ' · ' +
          s.count +
          ' / 4',
      );
      return;
    }
    el('rankRoster').textContent =
      s.mode === 'teams'
        ? s.names[0] + ' + ' + s.names[3] + '   vs   ' + s.names[1] + ' + ' + s.names[2]
        : s.names.join(' · ');
    message(
      (s.turn === s.seat ? 'Your veto — remove one map' : s.names[s.turn] + ' is choosing') +
        ' · ' +
        s.seconds +
        's',
    );
    const key = s.match + ':' + s.turn;
    if (el('rankMaps').dataset.turn === key) return;
    el('rankMaps').dataset.turn = key;
    el('rankMaps').replaceChildren(
      ...arenas.map((a, i) => {
        const btn = document.createElement('button');
        btn.className = 'secondary';
        btn.textContent = s.bans.includes(i) ? a.name + ' · banned' : a.name;
        btn.disabled = s.turn !== s.seat || s.bans.includes(i);
        btn.onclick = () => act('veto', { match: s.match, arena: i });
        return btn;
      }),
    );
  }
  let pending = Promise.resolve(),
    retries = 0;
  async function act(path, data) {
    clearTimeout(timer);
    const id = ++generation;
    // Serialize queue/veto/cancel so a late enqueue cannot undo Back.
    const op = pending.then(() => api(path, data));
    pending = op.catch(() => {});
    try {
      const s = await op;
      if (id !== generation) return;
      retries = 0;
      render(s);
      if (
        s.phase === 'idle' ||
        (s.phase === 'game' && s.room.state.result?.matchOver && s.delta != null)
      )
        return;
      timer = setTimeout(() => act('state'), s.phase === 'game' ? 60 : 650);
    } catch (error) {
      if (id !== generation) return;
      if (!token) {
        active = false;
        client = null;
        current = null;
        onExit('Sign in again to reconnect to ranked.');
        return;
      }
      if (current?.phase === 'game' && ++retries >= 8) {
        active = false;
        client = null;
        current = null;
        el('rankOpen').textContent = 'Rejoin ranked match';
        onExit('Connection interrupted. Your seat is reserved until this match ends.');
        return;
      }
      message(error.message);
      if (path === 'state' || path === 'veto') timer = setTimeout(() => act('state'), 800);
      else el('rankChoices').hidden = false;
    }
  }
  async function open() {
    el('rankOpen').disabled = true;
    try {
      if (!token && !(await auth(true)))
        throw Error('Sign in with Google Play Games to play ranked.');
      choose();
      await act('state');
    } catch (error) {
      el('resultText').textContent = error.message;
    } finally {
      el('rankOpen').disabled = false;
    }
  }
  async function exit() {
    if (!active) return;
    active = false;
    generation++;
    clearTimeout(timer);
    const s = current;
    current = null;
    client = null;
    const op = pending.then(() =>
      api(s?.phase === 'game' ? 'leave' : 'cancel', { match: s?.match }),
    );
    pending = op.catch(() => {});
    await pending;
    await api('profile')
      .then(badge)
      .catch(() => {});
  }
  for (const b of el('rankChoices').querySelectorAll('button')) {
    b.onclick = () => {
      mode = b.dataset.queue;
      el('rankChoices').hidden = true;
      act('queue', { mode, nickname: name() });
    };
  }
  if (identity) {
    el('rankPreview').hidden = true;
    el('rankOpen').hidden = false;
    el('rankOpen').onclick = open;
    el('rankOpen').disabled = true;
    auth(false)
      .catch(() => {})
      .finally(() => {
        el('rankOpen').disabled = false;
      });
  }
  return {
    exit,
    again: async () => {
      await exit();
      choose();
      await act('queue', { mode, nickname: name() });
    },
  };
}
