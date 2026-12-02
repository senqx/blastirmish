// A phone keeps only the last reply per guest. A mismatched acknowledgement
// (for example, a lost HTTP reply) gets a complete room on the next poll.
function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => equal(a[k], b[k]));
}

function changes(previous, next, skip) {
  const patch = {};
  for (const key of Object.keys(next))
    if (key !== skip && !equal(previous[key], next[key])) patch[key] = next[key];
  return patch;
}

export function roomFrame(peer, ack, room) {
  const base = peer.frame;
  const frame = (base ?? 0) + 1;
  const prev = peer.lastRoom;
  peer.frame = frame;
  peer.lastRoom = room;
  if (
    !prev?.state ||
    !room.state ||
    ack !== base ||
    prev.state.round !== room.state.round ||
    room.phase !== 'game'
  )
    return { frame, room };
  const patch = changes(prev, room, 'state');
  const state = changes(prev.state, room.state, 'players');
  const players = {};
  for (const p of room.state.players) {
    const diff = changes(prev.state.players[p.id], p);
    if (Object.keys(diff).length) players[p.id] = diff;
  }
  return { frame, base, patch, state, players };
}

export function readFrame(previous, ack, packet) {
  if (packet.room) return packet.room;
  if (!previous?.state || ack !== packet.base) throw Error('Missing LAN snapshot baseline.');
  const players = previous.state.players.map(p =>
    packet.players[p.id] ? { ...p, ...packet.players[p.id] } : p,
  );
  return { ...previous, ...packet.patch, state: { ...previous.state, ...packet.state, players } };
}
