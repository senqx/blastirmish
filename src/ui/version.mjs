// Use the same packaged version as the desktop and Android hosts.
export const { version: VERSION } = await (
  await fetch(new URL('./build.json', import.meta.url), { cache: 'no-store' })
).json();
export function mismatch(host, client = VERSION) {
  if (host === client) return '';
  const parts = v =>
    String(v ?? '0')
      .split('.')
      .map(Number);
  const a = parts(host),
    b = parts(client);
  const difference = a.map((v, i) => v - (b[i] ?? 0)).find(v => v) ?? 0;
  return difference > 0
    ? 'This lobby uses a newer version. Please update your game to connect.'
    : 'This lobby uses a different version. Ask the host to update before connecting.';
}
