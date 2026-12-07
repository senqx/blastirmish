import { LanPeer } from './lan-peer.mjs';
import { readFrame } from './room-frame.mjs';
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
    this.inputSeq = this.inFlight = 0;
  }
  get transportLabel() {
    if (!this.pollSession || !this.peer) return '';
    if (this.unreachable) return 'LAN · Reconnecting';
    return this.streaming ? 'LAN · Direct stream' : 'LAN · Polling';
  }
  linkLabel(seat) {
    if (this.unreachable) return seat === this.seat ? 'No link' : 'Unreachable';
    return this.links?.[seat] ?? '';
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
    if (!response.ok) {
      const error = new Error(reply.error || 'Connection failed.');
      error.status = response.status;
      throw error;
    }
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
    const metrics = () => ({ away: document.hidden, ms: this.reportMs });
    const measured = elapsed => {
      this.rtt = this.rtt == null ? elapsed : this.rtt * 0.8 + elapsed * 0.2;
      if (!(performance.now() < this.nextReport)) {
        this.reportMs = Math.min(9999, Math.max(1, 5 * Math.round(this.rtt / 5)));
        this.nextReport = performance.now() + 1000;
      }
    };
    this.visibility = () => {
      if (this.token) this.request('ping', metrics()).catch(() => {});
    };
    document.addEventListener('visibilitychange', this.visibility);
    if (reply.poll) {
      const session = this.token;
      let previous = reply.room,
        ack = -1,
        revision = reply.room.revision,
        misses = 0;
      const deliver = room => {
        const linksChanged = String(room.links) !== String(previous.links);
        previous = room;
        if (this.unreachable) {
          this.unreachable = false;
          this.onLink?.();
        }
        misses = 0;
        this.leader = room.leader;
        if (linksChanged || room.phase === 'game' || room.revision !== revision) this.onRoom(room);
        revision = room.revision;
      };
      // Keep the HTTP fallback warm until the first authoritative push arrives.
      // An in-flight fallback reply must never overwrite a newer pushed frame.
      let generation = 0,
        retryAt = 0,
        lastFrame = 0,
        lastPong = -1,
        directAck = -1,
        directRoom;
      const connect = async () => {
        if (!this.peer || !globalThis.RTCPeerConnection || performance.now() < retryAt) return;
        retryAt = performance.now() + 15000;
        let peer;
        try {
          this.direct?.close();
          peer = new LanPeer(packet => {
            if (this.pollSession !== session || this.direct !== peer) return;
            if (packet.pong !== undefined) {
              if (
                Number.isFinite(packet.pong) &&
                packet.pong > lastPong &&
                packet.pong <= this.pingSent
              ) {
                lastPong = packet.pong;
                measured(performance.now() - packet.pong);
              }
              return;
            }
            const room = readFrame(directRoom, directAck, packet);
            directAck = packet.frame;
            directRoom = room;
            generation++;
            lastFrame = performance.now();
            this.streaming = true;
            deliver(room);
          });
          this.direct = peer;
          directAck = -1;
          directRoom = null;
          const offer = await peer.describe();
          if (this.pollSession !== session) return;
          const { sdp } = await this.request('peer', { sdp: offer });
          if (this.pollSession === session) await peer.accept('answer', sdp);
        } catch {
          peer?.close(); // Some Wi-Fi policies disable direct data channels.
        }
      };
      const poll = async () => {
        if (this.pollSession !== session) return;
        if (
          this.streaming &&
          this.direct?.channel.readyState === 'open' &&
          performance.now() - lastFrame < 1600
        ) {
          this.pingSent = performance.now();
          this.direct.send({ ping: this.pingSent, ...metrics() });
          this.pollTimer = setTimeout(poll, 500);
          return;
        }
        if (this.streaming) {
          this.direct?.close();
          this.streaming = false;
          ack = -1;
          retryAt = performance.now() + 1500;
        }
        void connect();
        try {
          const sent = performance.now(),
            before = generation;
          const packet = await this.request('state', { ack, ...metrics() });
          if (this.pollSession !== session) return;
          if (generation === before) {
            const room = readFrame(previous, ack, packet);
            ack = packet.frame ?? -1;
            measured(performance.now() - sent);
            deliver(room);
          }
          if (this.pollSession !== session) return;
          this.pollTimer = setTimeout(
            poll,
            previous.phase === 'game' ? Math.max(0, 1000 / 30 - (performance.now() - sent)) : 300,
          );
        } catch (e) {
          if (this.pollSession !== session) return;
          if (this.streaming) {
            this.pollTimer = setTimeout(poll, 0);
          } else if (e instanceof PeerUnreachable) {
            if (++misses >= 2 && !this.unreachable) {
              this.unreachable = true;
              this.onLink?.();
            }
            this.pollTimer = setTimeout(poll, Math.min(1500, 200 * misses));
          } else this.onError(e.message);
        }
      };
      this.pollSession = session;
      this.pollTimer = setTimeout(poll, 0);
      return reply.room;
    }
    this.events = new EventSource(`/api/events?token=${encodeURIComponent(this.token)}`);
    // Each EventSource connection begins with a full baseline. TCP preserves
    // event order; reconnecting creates a new server-side baseline as well.
    let previous = null,
      ack = -1;
    this.events.onopen = () => {
      previous = null;
      ack = -1;
    };
    this.events.onmessage = e => {
      const packet = JSON.parse(e.data);
      const room = Number.isSafeInteger(packet.frame)
        ? readFrame(previous, ack, packet)
        : packet; // Compatibility with an older full-snapshot host.
      if (Number.isSafeInteger(packet.frame)) {
        previous = room;
        ack = packet.frame;
      }
      this.unreachable = false;
      this.leader = room.leader;
      this.onRoom(room);
    };
    this.heartbeat = setInterval(() => {
      const sent = performance.now();
      this.request('ping', metrics())
        .then(() => measured(performance.now() - sent))
        .catch(e => {
          if (this.token && e.status === 401) this.onError('Your lobby session ended.');
        });
    }, 2000);
    this.events.onerror = () => {
      // EventSource reconnects with the same seat token.
      this.unreachable = true;
      this.onLink?.();
    };
    this.leader = reply.room.leader;
    return reply.room;
  }
  input(x, y, bomb = false, round) {
    const key = `${x},${y}`,
      now = performance.now();
    if (
      !bomb &&
      key === this.lastInput &&
      (now - this.lastSent < 150 || (!this.ranked && !x && !y))
    )
      return;
    this.lastInput = key;
    this.lastSent = now;
    if (this.unreachable) return;
    if (this.ranked) {
      this.request('input', { x, y, bomb }).catch(e => this.onError(e.message));
      return;
    }
    const data = { x, y, bomb, seq: ++this.inputSeq, round };
    if (this.streaming && this.direct?.send({ input: data })) return;
    if (this.inFlight >= 2) {
      // Keep the latest intent, not a backlog of obsolete thumb positions.
      if (this.queued?.round === round && this.queued?.bomb) data.bomb = true;
      this.queued = data;
    } else this.sendInput(data);
  }
  async sendInput(data) {
    this.inFlight++;
    try {
      await this.request('input', data);
    } catch (e) {
      if (this.token && !(e instanceof PeerUnreachable)) this.onError(e.message);
    } finally {
      this.inFlight--;
      const next = this.queued;
      this.queued = null;
      if (next && this.token) this.sendInput(next);
    }
  }
  close() {
    if (this.visibility) document.removeEventListener('visibilitychange', this.visibility);
    this.queued = null;
    this.pollSession = null;
    this.streaming = false;
    this.direct?.close();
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
// At most one phone-host tick of visual prediction for the local player.
const LEAD_MS = 32;
function localLead(state, before, p, dt) {
  if (state.result || p.frozen || dt <= 0 || dt > 0.15) return null;
  const dx = p.x - before.x,
    dy = p.y - before.y;
  if ((dx !== 0) === (dy !== 0) || Math.hypot(dx, dy) > p.speed * dt + 0.001) return null;
  const vx = dx / dt / 1000,
    vy = dy / dt / 1000;
  const x = p.x + vx * LEAD_MS,
    y = p.y + vy * LEAD_MS;
  // Conservative clearance for the entire projected footprint. Around a
  // bomb, blocked tile or drop, wait for the engine's collision result.
  const loX = Math.round(Math.min(p.x, x) - 0.27),
    hiX = Math.round(Math.max(p.x, x) + 0.27);
  const loY = Math.round(Math.min(p.y, y) - 0.27),
    hiY = Math.round(Math.max(p.y, y) + 0.27);
  for (let row = loY; row <= hiY; row++)
    for (let col = loX; col <= hiX; col++) if (state.grid[row]?.[col] !== 'floor') return null;
  if (state.bombs.some(b => b.x >= loX && b.x <= hiX && b.y >= loY && b.y <= hiY)) return null;
  return { vx, vy, direction: Math.sign(dx) + ',' + Math.sign(dy) };
}

export class RemoteArena {
  constructor(snapshot, client) {
    this.client = client;
    this.pending = snapshot;
    this.sync();
  }
  sync() {
    if (!this.pending) return;
    const now = performance.now();
    if (this.players && this.pending.time > this.time) {
      const duration = Math.max(16, Math.min(100, (this.pending.time - this.time) * 1000));
      this.motion = this.players.map((p, i) => {
        const next = this.pending.players[i];
        if (!next.alive || !p.alive || Math.hypot(p.x - next.x, p.y - next.y) > 1.5) return null;
        const [x, y] = this.position(p, now);
        const lead =
          p.id === this.client.seat
            ? localLead(this.pending, p, next, this.pending.time - this.time)
            : null;
        const ms =
          lead && lead.direction === this.client.lastInput ? Math.min(LEAD_MS, duration) : 0;
        // One continuous segment. Adding prediction on top of a faster interpolation
        // produced a burst of speed followed by a stall between snapshots.
        return {
          x,
          y,
          since: now,
          duration,
          endX: next.x + (ms ? lead.vx * ms : 0),
          endY: next.y + (ms ? lead.vy * ms : 0),
          predicted: !!ms,
        };
      });
    }
    // Most frames share the same immutable flame list.
    const fire = this.fireSource === this.pending.fire ? this.fire : new Map(this.pending.fire);
    this.fireSource = this.pending.fire;
    Object.assign(this, this.pending);
    this.fire = fire;
    this.pending = null;
  }
  // Remote players interpolate; only our own figure may lead a confirmed position.
  position(p, now) {
    const from = this.motion?.[p.id];
    if (!from) return [p.x, p.y];
    const t = Math.min(1, Math.max(0, (now - from.since) / from.duration));
    return [from.x + (from.endX - from.x) * t, from.y + (from.endY - from.y) * t];
  }
  tick() {
    this.sync();
  }
  tile(x, y) {
    return this.grid[y]?.[x] ?? 'solid';
  }
  move(id, x, y) {
    const motion = this.motion?.[id];
    if (motion?.predicted && this.client.lastInput !== x + ',' + y) {
      // Stop leading immediately without rewinding the displayed position.
      const at = performance.now();
      const [px, py] = this.position(this.players[id], at);
      this.motion[id] = { x: px, y: py, endX: px, endY: py, since: at, duration: 1 };
    }
    this.client.input(x, y, false, this.round);
    return true;
  }
  place() {
    this.client.input(...(this.client.lastInput || '0,0').split(',').map(Number), true, this.round);
    return true;
  }
}
