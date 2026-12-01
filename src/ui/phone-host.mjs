import { VERSION, mismatch } from './version.mjs';
// A phone hosts its C++ arena through WASM. The native plugin serves the game
// to browsers and forwards room commands; only the host advances simulation.
import { Arena } from './engine/bridge.mjs';
import { lobbyConfig, chairTeam, initialChairs, exchangeChairs } from './lineup.mjs';

const token = () =>
  [...crypto.getRandomValues(new Uint32Array(4))]
    .map(x => x.toString(16).padStart(8, '0'))
    .join('');
const now = () => performance.now() / 1000;

// The native HTTP listener is process-wide. A quick back/reopen must wait
// until the previous room has finished closing its sockets.
let available = Promise.resolve();

export class PhoneHost {
  constructor(plugin) {
    this.plugin = plugin;
    this.accepting = true;
    this.clients = new Map();
    this.seat = this.leader = 0;
    this.slots = Array(4).fill(null);
    this.chairs = initialChairs();
    this.swap = null;
    this.revision = 0;
    this.mode = 'ffa';
    this.skill = 60;
    this.phase = 'lobby';
    this.onRoom = this.onError = () => {};
    this.paused = false;
    this.countdown = this.nextRoundIn = 0;
  }
  snapshot() {
    const { slots, mode, skill, phase, leader, revision, countdown, nextRoundIn, paused } = this;
    return {
      slots: slots.map(s => s && { ...s }),
      chairs: [...this.chairs],
      swap: this.swap,
      mode,
      skill,
      phase,
      leader,
      revision,
      countdown,
      nextRoundIn,
      paused,
      state: this.state,
    };
  }
  add(name) {
    if (typeof name !== 'string' || !name.trim()) throw Error('Enter a nickname.');
    const seat = this.slots.findIndex(s => !s);
    if (!this.accepting || seat < 0 || this.phase !== 'lobby')
      throw Error('This lobby is full or already playing.');
    name = name.trim().slice(0, 20);
    const names = new Set([
      'bot 1',
      'bot 2',
      'bot 3',
      ...this.slots.filter(Boolean).map(s => s.name.toLowerCase()),
    ]);
    let unique = name;
    for (let i = 2; names.has(unique.toLowerCase()); i++)
      unique = name.slice(0, 19 - String(i).length) + ' ' + i;
    this.slots[seat] = { kind: 'human', team: chairTeam(this.chairs[seat]), name: unique };
    const key = token();
    this.clients.set(key, { seat, seen: now() });
    this.revision++;
    return { token: key, seat, room: this.snapshot(), poll: true };
  }
  async join(name) {
    const previous = available;
    available = new Promise(resolve => {
      this.release = resolve;
    });
    await previous;
    try {
      this.key = this.add(name).token;
      this.listener = await this.plugin.addListener('request', async e => {
        let body,
          status = 200;
        try {
          if (e.path === 'join') {
            const problem = mismatch(VERSION, e.data.version ?? '0');
            if (problem) throw Error(problem);
            if (e.data.intent === 'create') throw Error('Use Connect to join this lobby.');
            body = this.add(e.data.nickname);
            this.publish();
          } else body = this.command(e.path, e.data, e.token);
        } catch (err) {
          status = 400;
          body = { error: err.message };
        }
        await this.plugin.reply({ id: e.id, status, body }).catch(() => {});
      });
      const host = await this.plugin.start({ name: this.slots[0].name });
      this.address = host.url;
      this.last = now();
      this.timer = setInterval(() => this.step(), 50);
      return this.snapshot();
    } catch (e) {
      await this.leave();
      throw e;
    }
  }
  publish() {
    this.revision++;
    const owner = this.slots[this.leader];
    this.plugin
      .advertise({
        name: owner?.name || '',
        players: this.slots.filter(Boolean).length,
        mode: this.mode,
        open: this.phase === 'lobby' && this.slots.some(s => !s),
      })
      .catch(() => {});
    this.onRoom(this.snapshot());
  }
  step() {
    const t = now(),
      dt = Math.min(0.1, t - this.last);
    this.last = t;
    for (const [key, c] of this.clients) if (key !== this.key && t - c.seen > 10) this.remove(key);
    if (this.phase !== 'game' || this.paused) return;
    if (this.countdown > 0) this.countdown = Math.max(0, this.countdown - dt);
    else if (this.state?.result && !this.state.result.matchOver) {
      this.nextRoundIn -= dt;
      if (this.nextRoundIn <= 0) {
        if (this.config().error) {
          this.phase = 'lobby';
          this.state = null;
          this.publish();
          return;
        }
        this.arena.resetRound();
        this.countdown = 3;
        this.nextRoundIn = 0;
      }
    } else if (!this.state?.result) this.arena.tick(dt);
    this.sync();
    this.onRoom(this.snapshot());
  }
  sync() {
    const previous = this.state?.result;
    // RemoteArena expects the same wire representation as the desktop host.
    const { fire, ...state } = this.arena;
    this.state = { ...state, fire: [...fire] };
    if (!previous && state.result && !state.result.matchOver) this.nextRoundIn = 6.8;
  }
  config() {
    const slots = this.slots.map((s, i) =>
      s
        ? { ...s, connected: s.kind === 'human' }
        : { kind: 'empty', team: chairTeam(this.chairs[i]) },
    );
    return lobbyConfig(slots, this.mode, this.theme);
  }
  remove(key) {
    const c = this.clients.get(key);
    this.swap = null;
    this.clients.delete(key);
    this.slots[c.seat] = null;
    if (this.phase === 'game') {
      this.arena.disconnectPlayer(c.seat);
      this.arena.sync();
      this.sync();
    }
    if (c.seat === this.leader) this.leader = this.slots.findIndex(s => s?.kind === 'human');
    this.publish();
  }
  command(path, data, key) {
    const c = this.clients.get(key);
    if (!c) throw Error('Your lobby session ended.');
    c.seen = now();
    if (path === 'state') return { room: this.snapshot() };
    if (path === 'ping') return {};
    if (path === 'leave') {
      this.remove(key);
      return {};
    }
    if (path === 'input') {
      if (this.phase === 'game' && !this.paused && !this.countdown) {
        const { x, y, bomb } = data;
        if (![-1, 0, 1].includes(x) || ![-1, 0, 1].includes(y)) throw Error('Invalid movement.');
        this.arena.move(c.seat, x, y);
        if (bomb === true) this.arena.place(c.seat);
      }
      return {};
    }
    if (path === 'chairs') {
      const { target, action, revision } = data;
      if (this.phase !== 'lobby' || this.mode !== 'teams' || revision !== this.revision)
        throw Error('The lineup changed. Choose a seat again.');
      if (action === 'choose') {
        if (this.swap || !Number.isInteger(target) || target < 0 || target > 3 || target === c.seat)
          throw Error('This seat is unavailable.');
        if (this.slots[target]?.kind === 'human') {
          if (this.slots[target].team === this.slots[c.seat].team)
            throw Error('Choose an opponent.');
          this.swap = { from: c.seat, to: target };
        } else exchangeChairs(this.chairs, this.slots, c.seat, target);
      } else if (
        this.swap &&
        ((c.seat === this.swap.to && ['accept', 'decline'].includes(action)) ||
          (c.seat === this.swap.from && action === 'cancel'))
      ) {
        if (action === 'accept')
          exchangeChairs(this.chairs, this.slots, this.swap.from, this.swap.to);
        this.swap = null;
      } else throw Error('This request is no longer available.');
      this.publish();
      return { room: this.snapshot() };
    }
    if (c.seat !== this.leader) throw Error('Only the leader can change the lobby.');
    if (path === 'pause' && this.phase === 'game') this.paused = !!data.paused;
    else if (path === 'lobby' && this.phase === 'game') {
      this.phase = 'lobby';
      this.state = this.arena = null;
      this.paused = false;
    } else if (this.phase !== 'lobby') throw Error('Return to the lobby first.');
    else if (path === 'offline') {
      if (key !== this.key || this.clients.size !== 1) throw Error('Another player is connected.');
      this.accepting = false;
      return {};
    } else if (path === 'leader') {
      if (this.slots[data.seat]?.kind !== 'human' || !Number.isInteger(data.seat))
        throw Error('Choose a connected player.');
      this.leader = data.seat;
    } else if (path === 'configure') {
      if (
        !Array.isArray(data.slots) ||
        data.slots.length !== 4 ||
        !['ffa', 'teams'].includes(data.mode) ||
        !Number.isInteger(data.skill) ||
        data.skill < 0 ||
        data.skill > 110
      )
        throw Error('Invalid lineup.');
      const chairs =
        this.clients.size === 1 &&
        Array.isArray(data.chairs) &&
        data.chairs.length === 4 &&
        initialChairs().every(id => data.chairs.includes(id))
          ? [...data.chairs]
          : this.chairs;
      const slots = data.slots.map((s, i) => {
        if (!s || ![0, 1].includes(s.team)) throw Error('Invalid team.');
        if (this.slots[i]?.kind === 'human')
          return { ...this.slots[i], team: chairTeam(chairs[i]) };
        return s.kind === 'bot'
          ? { kind: 'bot', name: 'Bot ' + i, team: chairTeam(chairs[i]) }
          : null;
      });
      this.swap = null;
      this.chairs = chairs;
      this.slots = slots;
      this.skill = data.skill;
      this.mode = data.mode;
    } else if (path === 'start') {
      if (
        !Number.isInteger(data.theme) ||
        data.theme < 0 ||
        data.theme > 5 ||
        ![0, 1].includes(data.layout)
      )
        throw Error('Invalid map.');
      this.theme = data.theme;
      const cfg = this.config();
      if (cfg.error) throw Error(cfg.error);
      this.arena = new Arena(data.layout, this.skill, cfg);
      this.swap = null;
      this.phase = 'game';
      this.countdown = 3;
      this.nextRoundIn = 0;
      this.paused = false;
      this.state = null;
      this.sync();
    } else throw Error('Unknown room command.');
    this.publish();
    return { room: this.snapshot() };
  }
  async request(path, data = {}) {
    return this.command(path, data, this.key);
  }
  input(x, y, bomb = false) {
    this.lastInput = x + ',' + y;
    this.command('input', { x, y, bomb }, this.key);
  }
  async close() {
    await this.leave();
  }
  leave() {
    return (this.closing ??= this.shutdown());
  }
  async shutdown() {
    this.accepting = false;
    clearInterval(this.timer);
    this.clients.clear();
    try {
      await this.listener?.remove();
    } finally {
      this.listener = null;
      try {
        await this.plugin.stop();
      } finally {
        this.release?.();
      }
    }
  }
}
