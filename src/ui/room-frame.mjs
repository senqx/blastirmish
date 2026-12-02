// Each peer retains one baseline. Loss, a new phase or a new round requires a
// complete snapshot; normal ticks contain only fields that actually changed.
function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i])) return false;
    return true;
  }
  for (const k in a) if (!equal(a[k], b[k])) return false;
  for (const k in b) if (!(k in a)) return false;
  return true;
}

function changes(previous, next, skip, skip2) {
  let patch;
  for (const key in next)
    if (key !== skip && key !== skip2 && !equal(previous[key], next[key]))
      (patch ??= {})[key] = next[key];
  return patch;
}

export function roomFrame(peer, ack, room, frame = (peer.frame ?? 0) + 1) {
  const base = peer.frame,
    prev = peer.lastRoom;
  peer.frame = frame;
  peer.lastRoom = room;
  if (!prev || ack !== base || prev.phase !== room.phase || prev.state?.round !== room.state?.round)
    return { frame, room };
  const packet = { frame, base };
  const patch = changes(prev, room, 'state');
  if (patch) packet.patch = patch;
  if (!room.state) return packet;

  const last = prev.state,
    next = room.state;
  const state = changes(last, next, 'players', 'grid');
  if (state) packet.state = state;
  // The engine already invalidates its terrain renderer on every tile edit.
  if (next.terrainRevision == null || last.terrainRevision !== next.terrainRevision) {
    const width = next.grid[0].length;
    for (let y = 0; y < next.grid.length; y++)
      for (let x = 0; x < width; x++)
        if (next.grid[y][x] !== last.grid[y][x])
          (packet.tiles ??= []).push(y * width + x, next.grid[y][x]);
  }
  for (const p of next.players) {
    const diff = changes(last.players[p.id], p);
    if (diff) (packet.players ??= {})[p.id] = diff;
  }
  return packet;
}

export function readFrame(previous, ack, packet) {
  if (packet.room) return packet.room;
  if (!previous || ack !== packet.base) throw Error('Missing LAN snapshot baseline.');
  if (!packet.state && !packet.players && !packet.tiles)
    return packet.patch ? { ...previous, ...packet.patch } : previous;
  const state = { ...previous.state, ...packet.state };
  if (packet.players)
    state.players = state.players.map(p =>
      packet.players[p.id] ? { ...p, ...packet.players[p.id] } : p,
    );
  if (packet.tiles) {
    const old = state.grid,
      grid = old.slice(),
      width = old[0].length;
    for (let i = 0; i < packet.tiles.length; i += 2) {
      const cell = packet.tiles[i],
        y = Math.floor(cell / width);
      if (grid[y] === old[y]) grid[y] = old[y].slice();
      grid[y][cell % width] = packet.tiles[i + 1];
    }
    state.grid = grid;
  }
  return { ...previous, ...packet.patch, state };
}
