import assert from 'node:assert/strict';
import { roomCode, parseRoomCode } from '../src/ui/room-code.mjs';

for (const [host, ip, port] of [
  ['10.0.0.1', 0x0a000001, 1],
  ['172.20.10.123', 0xac140a7b, 49152],
  ['192.168.1.2', 0xc0a80102, 5555],
  ['192.168.255.254', 0xc0a8fffe, 65535],
]) {
  const code = roomCode('http://' + host + ':' + port);
  assert.deepEqual(parseRoomCode(code), { ip, port });
  assert.deepEqual(
    parseRoomCode(
      code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'O').replaceAll('1', 'l'),
    ),
    { ip, port },
  );
  assert.throws(() => parseRoomCode(code.slice(0, -1) + (code.endsWith('3') ? '4' : '3')));
}
assert.throws(() => parseRoomCode('0000-0000-000'));
console.log('Room code checks passed');
