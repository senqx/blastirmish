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
