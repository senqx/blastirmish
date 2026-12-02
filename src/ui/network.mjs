import { VERSION, mismatch } from './version.mjs';
class PeerUnreachable extends Error {}

// LAN transport. The host's native C++ process owns simulation and round results.
export class LanClient {
  constructor(peer = null) {
    this.peer = peer;
    this.token = null;
    this.seat = 0;
    this.leader = 0;
    this.events = null;
    this.heartbeat = null;
    this.onRoom = () => {};
    this.onError = () => {};
    this.lastInput = '';
    this.lastSent = 0;
  }
  async request(path, data = {}) {
    if (this.peer) {
      const { endpoint, native } = this.peer;
      let reply;
      try {
        reply = await native.roomRequest({ endpoint, path, token: this.token || '', data });
      } catch (error) {
        throw new PeerUnreachable(error.message || 'Lost contact with the lobby.');
      }
      if (reply.error) throw Error(reply.error);
      return reply;
    }
    const response = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(5000),
    });
    let reply;
    try {
      reply = await response.json();
    } catch {
      throw new Error('Open the game through the LAN host address to connect.');
    }
    if (!response.ok) throw new Error(reply.error || 'Connection failed.');
    return reply;
  }
  async join(nickname, intent = 'join') {
    // A legacy host would silently ignore the version in a join request.
    // Require its public version first, before reserving a seat.
    let host;
    try {
      host = this.peer
        ? (await this.request('version')).version
        : (
            await (
              await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(3000) })
            ).json()
          ).version;
    } catch {
      throw Error(
        'Cannot reach the host. Keep its lobby open and use the same Wi-Fi. Office or guest Wi-Fi may block phone-to-phone connections.',
      );
    }
    const problem = mismatch(host);
    if (problem) throw Error(problem);
    const reply = await this.request('join', {
      nickname,
      intent,
      version: VERSION,
      poll: !!this.peer,
    });
    this.token = reply.token;
    this.seat = reply.seat;
    this.leader = reply.room.leader;
    if (reply.poll) {
      const session = this.token;
      let revision = reply.room.revision,
        misses = 0;
      const poll = async () => {
        try {
          const { room } = await this.request('state');
          if (this.pollSession !== session) return;
          misses = 0;
          this.leader = room.leader;
          if (room.phase === 'game' || room.revision !== revision) this.onRoom(room);
          revision = room.revision;
          this.pollTimer = setTimeout(poll, room.phase === 'game' ? 50 : 300);
        } catch (e) {
          if (this.pollSession !== session) return;
          if (e instanceof PeerUnreachable && ++misses <= 2)
            this.pollTimer = setTimeout(poll, 250 * misses);
          else this.onError(e.message);
        }
      };
      this.pollSession = session;
      this.pollTimer = setTimeout(poll, 0);
      return reply.room;
    }
    this.events = new EventSource(`/api/events?token=${encodeURIComponent(this.token)}`);
    this.events.onmessage = e => {
      const room = JSON.parse(e.data);
      this.leader = room.leader;
      this.onRoom(room);
    };
    this.heartbeat = setInterval(
      () => this.request('ping').catch(e => this.onError(e.message)),
      2000,
    );
    this.events.onerror = () => {
      this.events?.close();
      this.onError('Connection to the host was lost. Return to the menu and join again.');
    };
    this.leader = reply.room.leader;
    return reply.room;
  }
  input(x, y, bomb = false) {
    const key = `${x},${y}`,
      now = performance.now();
    if (!bomb && key === this.lastInput && now - this.lastSent < 150) return;
    this.lastInput = key;
    this.lastSent = now;
    this.request('input', { x, y, bomb }).catch(e => {
      // Polling owns connection health. Never replay a lost bomb press.
      if (this.token && !(e instanceof PeerUnreachable)) this.onError(e.message);
    });
  }
  close() {
    this.pollSession = null;
    clearTimeout(this.pollTimer);
    clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.events?.close();
    this.events = null;
  }
  async leave() {
    this.close();
    if (this.token) await this.request('leave').catch(() => {});
    this.token = null;
  }
}
export class RemoteArena {
  constructor(snapshot, client) {
    this.client = client;
    this.pending = snapshot;
    this.sync();
  }
  sync() {
    if (!this.pending) return;
    Object.assign(this, this.pending);
    this.fire = new Map(this.pending.fire);
    this.pending = null;
  }
  tick() {
    this.sync();
  }
  tile(x, y) {
    return this.grid[y]?.[x] ?? 'solid';
  }
  move(id, x, y) {
    this.client.input(x, y);
    return true;
  }
  place() {
    this.client.input(...(this.client.lastInput || '0,0').split(',').map(Number), true);
    return true;
  }
}
