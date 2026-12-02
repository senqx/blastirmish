// Bars describe game RTT, not the Wi-Fi radio's signal strength. Labels such
// as Host, Away and Disconnected are statuses, never latency samples.
export function signalBars(label) {
  const sample = /^(\d+) ms$/.exec(label);
  if (!sample) return '';
  const ms = Number(sample[1]);
  const [level, quality] = ms <= 60 ? [3, 'Good'] : ms <= 120 ? [2, 'Fair'] : [1, 'Poor'];
  return `<span class="signal-bars bars-${level}" role="img" aria-label="${quality} connection" title="${quality} connection"><i></i><i></i><i></i></span>`;
}
