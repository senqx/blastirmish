// Dunes arena: sandstone pillars, clay jars, a sand sea and the sandworm.
// Blocks share the common silhouette: top face y-6..39, front face to y+54.
function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

export const dunesFloor = {
  '#182022': '#5b4328',
  '#273032': '#9a7546',
  '#20292c': '#7c5d36',
  '#303a3b': '#c39a60',
  '#343e3f': '#cfa86c',
  '#68736c66': '#f6dfb366',
  '#4c5955': '#ddba82',
};
export const dunesRim = [
  [17, '#3c2a17aa'],
  [13, '#5c4227'],
  [10, '#7a5a36'],
  [7, '#9b7849'],
];

export function dunesBlock(c, x, y, fragile, variant) {
  c.save();
  c.translate(x, y);
  box(c, 5, 12, 50, 44, 8, '#2a1c0e55');
  if (fragile) {
    // A wide clay jar; its rim and colored band read as breakable.
    box(c, 7, 4, 46, 50, 16, '#7d4a29');
    box(c, 7, -2, 46, 46, 18, '#c27a45');
    box(c, 15, -8, 30, 10, 5, '#9a5a32');
    box(c, 18, -7, 24, 5, 3, '#3b2414');
    box(c, 8, 14, 44, 7, 3, variant % 2 ? '#e2b56a' : '#4f8fa3');
    box(c, 13, 2, 9, 12, 4, '#e39a63');
  } else {
    // Layered sandstone pillar.
    box(c, 5, 1, 50, 53, 9, '#7d5b34');
    box(c, 5, -6, 50, 45, 9, '#d3ad73');
    c.strokeStyle = '#b38a55';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(9, 12);
    c.quadraticCurveTo(30, 6, 51, 13);
    c.moveTo(9, 25);
    c.quadraticCurveTo(30, 20, 51, 27);
    c.stroke();
    box(c, 10, -3, 20, 4, 2, '#ecd09b');
    c.strokeStyle = '#6a4b29';
    c.beginPath();
    c.moveTo(14, 44);
    c.quadraticCurveTo(30, 40, 46, 45);
    c.stroke();
  }
  c.restore();
}

// Tiles about to be swallowed tremble with expanding ripples.
export function dunesWarning(c, x, y, time, progress) {
  c.save();
  c.strokeStyle = `rgba(70, 40, 15, ${0.25 + 0.5 * progress})`;
  c.lineWidth = 2;
  for (let i = 0; i < 2; i++) {
    const t = (time * 1.6 + i * 0.5) % 1;
    c.beginPath();
    c.ellipse(x + 30, y + 30, 6 + 20 * t, 4 + 12 * t, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();
}

// Deep sand seen through sunken tiles: a dark, slowly swirling pit.
export function dunesSurface(c, w, h, time) {
  c.fillStyle = '#2a1a0d';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#4a321b';
  c.lineWidth = 3;
  for (let i = 0; i < 18; i++) {
    c.beginPath();
    for (let x = 0; x <= w; x += 30) {
      const y = i * 56 + Math.sin(x / 70 + time * 0.8 + i) * 8;
      x ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.stroke();
  }
}

// The worm bursts out along a whole row or column: a segmented arc with an
// open, toothed mouth travelling from one end to the other.
export function sandworm(c, cells, age) {
  const t = Math.min(1, age / 0.9);
  const xs = cells.map(cell => (cell % 15) * 60 + 30),
    ys = cells.map(cell => Math.floor(cell / 15) * 60 + 30);
  const horizontal = new Set(ys).size === 1;
  const from = horizontal ? Math.min(...xs) - 60 : Math.min(...ys) - 60;
  const to = horizontal ? Math.max(...xs) + 60 : Math.max(...ys) + 60;
  const fixed = horizontal ? ys[0] : xs[0];
  const head = from + (to - from) * t;
  const point = (along, lift) => (horizontal ? [along, fixed - lift] : [fixed + lift, along]);
  c.save();
  c.globalAlpha = t > 0.85 ? (1 - t) / 0.15 : 1;
  for (let i = 10; i >= 0; i--) {
    const along = head - i * 26 * Math.sign(to - from);
    if ((along - from) * Math.sign(to - from) < 0) continue;
    const [px, py] = point(along, Math.sin(Math.min(1, i / 10) * Math.PI) * 26);
    const r = 24 - i * 0.9;
    c.fillStyle = i % 2 ? '#a87a4c' : '#c69660';
    c.beginPath();
    c.ellipse(px, py, r, r * 0.92, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#7a5531';
    c.lineWidth = 2;
    c.stroke();
  }
  const [hx, hy] = point(head, 6);
  c.fillStyle = '#5a1f1a';
  c.beginPath();
  c.arc(hx, hy, 19, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#f3e6c8';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    c.beginPath();
    c.moveTo(hx + Math.cos(a) * 19, hy + Math.sin(a) * 19);
    c.lineTo(hx + Math.cos(a + 0.18) * 11, hy + Math.sin(a + 0.18) * 11);
    c.lineTo(hx + Math.cos(a + 0.36) * 19, hy + Math.sin(a + 0.36) * 19);
    c.fill();
  }
  c.restore();
}

// Rolling dunes, sun-bleached rocks and a ridge of worm tracks.
export function dunesScenery() {
  let markup =
    '<defs><linearGradient id="dune-sky" x2="0" y2="1"><stop stop-color="#e2b877"/><stop offset="1" stop-color="#b9824a"/></linearGradient></defs><rect width="1020" height="960" fill="url(#dune-sky)"/>';
  for (let i = 0; i < 7; i++) {
    const y = 30 + i * 140;
    markup += `<path d="M-20 ${y + 60}Q150 ${y} 330 ${y + 50}T690 ${y + 40}T1040 ${y + 55}V${y + 120}H-20Z" fill="${i % 2 ? '#c99556' : '#d6a666'}" opacity=".7"/>`;
  }
  for (const [x, y] of [
    [40, 80],
    [960, 120],
    [30, 860],
    [975, 880],
    [510, 925],
    [510, 30],
  ])
    markup += `<path d="M${x - 22} ${y + 10}l10-18 20-4 14 14-6 12Z" fill="#8a6a45"/><path d="M${x - 16} ${y}l8-12 16-2" fill="none" stroke="#e8cf9e" stroke-width="3"/>`;
  markup +=
    '<path d="M60 300q30 60 0 120t0 120 0 120M960 280q-30 60 0 120t0 120 0 120" fill="none" stroke="#8b5f35" stroke-width="18" stroke-linecap="round" stroke-dasharray="2 26" opacity=".45"/>';
  return markup;
}

export const dunesIcon = `
  <circle cx="122" cy="22" r="10" fill="#ffe1a0"/>
  <path d="M6 96q30-26 62-12t50-6 36 8v16H6Z" fill="#c99556"/>
  <path d="M6 70q34-20 70-4t78-6v40H6Z" fill="#dcae6c"/>
  <path d="M48 84q-4-30 14-46 20-14 32 6l-8 6q-8-12-18-2-12 12-6 36Z" fill="#b5875a" stroke="#7a5531" stroke-width="2"/>
  <circle cx="94" cy="40" r="12" fill="#5a1f1a"/>
  <path d="M82 40l4-3 2 5 4-5 2 5 4-5 2 5 4-3" fill="none" stroke="#f3e6c8" stroke-width="2"/>
  <path d="M84 50q10 4 20-2" fill="none" stroke="#f3e6c8" stroke-width="2"/>
  <path d="M58 52q6 2 10 0M54 64q6 2 10 0M54 76q6 2 10 0" stroke="#7a5531" stroke-width="2" fill="none"/>
  <path d="M30 88q10-6 20 0M110 90q10-6 20 0" stroke="#f1d6a2" stroke-width="2" fill="none"/>
  <path d="M20 78l8-14 8 14Z" fill="#d3ad73"/><path d="M20 78h16v6H20Z" fill="#7d5b34"/>`;
