import assert from 'node:assert/strict';
import { roomFrame, readFrame } from '../src/ui/room-frame.mjs';

const peer = {};
const snapshot = {
  phase: 'game',
  slots: [],
  state: {
    round: 1,
    time: 0,
    grid: [['floor']],
    fire: [],
    players: [{ id: 0, x: 1, alive: true }],
  },
};
const initial = roomFrame(peer, -1, snapshot);
const next = structuredClone(snapshot);
next.state.time = 1;
next.state.players[0].x = 2;
next.state.fire = [[0, 3]];
const delta = roomFrame(peer, initial.frame, next);
assert.deepEqual(delta.players, { 0: { x: 2 } });
assert.ok(!('grid' in delta.state));
assert.deepEqual(readFrame(initial.room, initial.frame, delta), next);
const afterLoss = structuredClone(next);
afterLoss.state.fire = [];
afterLoss.state.grid = [['void']];
const recovered = roomFrame(peer, initial.frame, afterLoss);
assert.deepEqual(recovered.room, afterLoss);
const round = structuredClone(snapshot);
round.state.round++;
assert.deepEqual(roomFrame(peer, recovered.frame, round).room, round);
console.log('PASS compact snapshots, packet loss recovery and new round baseline');

// Crates, hazards and gates edit only touched rows; previous snapshots must
// remain usable by interpolation and peers that missed a broadcast.
const terrainPeer = {};
const old = {
  ...snapshot,
  state: {
    ...snapshot.state,
    terrainRevision: 15,
    grid: [
      ['floor', 'fragile'],
      ['solid', 'floor'],
    ],
  },
};
const initialTerrain = roomFrame(terrainPeer, -1, old);
const edited = structuredClone(old);
edited.state.grid[0][1] = 'void';
edited.state.terrainRevision++;
const edit = roomFrame(terrainPeer, initialTerrain.frame, edited, 17);
assert.deepEqual(edit.tiles, [1, 'void']);
const merged = readFrame(old, initialTerrain.frame, edit);
assert.deepEqual(merged, edited);
assert.equal(merged.state.players, old.state.players);
assert.equal(merged.state.grid[1], old.state.grid[1]);
assert.equal(old.state.grid[0][1], 'fragile');
assert.equal(readFrame(merged, 17, roomFrame(terrainPeer, 17, edited)), merged);
