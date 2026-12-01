// Six bytes (Wi-Fi IPv4 and port), plus a check character. No directory,
// internet connection or account is required. This identifies a room address;
// normal version, capacity and session checks still apply on the host.
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const check = digits =>
  alphabet[[...digits].reduce((n, c) => (n * 17 + alphabet.indexOf(c)) % 32, 0)];
export function roomCode(address) {
  if (!address) return '';
  const { hostname, port } = new URL(address);
  const octets = hostname.split('.');
  if (octets.length !== 4 || !port) return '';
  let n = octets.reduce((v, b) => v * 256 + Number(b), 0) * 65536 + Number(port);
  let digits = '';
  for (let i = 0; i < 10; i++) {
    digits = alphabet[n % 32] + digits;
    n = Math.floor(n / 32);
  }
  return digits.slice(0, 4) + '-' + digits.slice(4, 8) + '-' + digits.slice(8) + check(digits);
}
export function parseRoomCode(text) {
  const code = text.toUpperCase().replace(/[\s-]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  const digits = code.slice(0, -1);
  if (
    code.length !== 11 ||
    [...code].some(c => !alphabet.includes(c)) ||
    check(digits) !== code.at(-1)
  )
    throw Error('Check the room code and try again.');
  const n = [...digits].reduce((v, c) => v * 32 + alphabet.indexOf(c), 0);
  if (n >= 2 ** 48 || n % 65536 === 0) throw Error('Invalid room code.');
  return { ip: Math.floor(n / 65536), port: n % 65536 };
}
