import assert from 'node:assert/strict';
import readline from 'node:readline';
import { readFrame } from '../../src/ui/room-frame.mjs';

let previous;
let ack = -1;
for await (const line of readline.createInterface({ input: process.stdin })) {
  const { packet, expected, ack: pollAck } = JSON.parse(line);
  if (pollAck !== undefined) {
    assert.equal(pollAck, ack);
  } else if (packet.frame === 1) {
    assert.ok(packet.room);
    previous = undefined;
    ack = -1;
  } else {
    assert.equal(packet.frame, ack + 1);
  }
  previous = readFrame(previous, ack, packet);
  ack = packet.frame;
  assert.deepEqual(previous, expected);
}
