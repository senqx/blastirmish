// Classic arena: a grass field, stone pillars, brick blocks and falling walls.
// Blocks share the common silhouette: top face y-6..39, front face to y+54.
function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

// Turf blocks: the shared floor slab with grass on top and soil in front.
export const classicFloor = {
  '#182022': '#2e2116',
  '#273032': '#6b4a2e',
  '#20292c': '#563a22',
  '#303a3b': '#5aa44d',
  '#343e3f': '#63ad54',
  '#68736c66': '#c9f0a077',
  '#4c5955': '#3f7d39',
  '#15202488': '#3a281888',
  '#6d797255': '#8fd47755',
  '#69766e55': '#8fd47755',
};
// Grass details drawn over the slab: a fringe over the soil, tufts and the
// occasional flower.
export function classicTurf(c, x, y, variant) {
  c.save();
  c.fillStyle = '#4d9443';
  c.beginPath();
  c.moveTo(x + 9, y + 46);
  for (let i = 0; i <= 8; i++) c.lineTo(x + 9 + i * 5.5, y + (i % 2 ? 51 : 46));
  c.lineTo(x + 53, y + 46);
  c.fill();
  c.strokeStyle = '#8fd477';
  c.lineWidth = 1.6;
  c.lineCap = 'round';
  for (const [tx, ty] of [
    [14 + (variant % 3) * 9, 14 + (variant % 4) * 4],
    [38 - (variant % 2) * 8, 33 - (variant % 3) * 5],
  ]) {
    c.beginPath();
    c.moveTo(x + tx - 3, y + ty - 4);
    c.lineTo(x + tx, y + ty);
    c.lineTo(x + tx + 1, y + ty - 6);
    c.moveTo(x + tx, y + ty);
    c.lineTo(x + tx + 4, y + ty - 3);
    c.stroke();
  }
  if (variant % 7 === 3) {
    c.fillStyle = '#fff7d6';
    for (const [fx, fy] of [
      [0, -2.5],
      [2.5, 0],
      [0, 2.5],
      [-2.5, 0],
    ]) {
      c.beginPath();
      c.arc(x + 42 + fx, y + 17 + fy, 2, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#ffc94d';
    c.beginPath();
    c.arc(x + 42, y + 17, 1.6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

export function classicBlock(c, x, y, fragile) {
  c.save();
  c.translate(x, y);
  box(c, 5, 12, 50, 44, 8, '#0f1d1266');
  if (fragile) {
    // Breakable brick block with mortar lines and a lit top edge.
    box(c, 6, 1, 48, 53, 6, '#7a3d2a');
    box(c, 6, -6, 48, 44, 6, '#c8673f');
    box(c, 6, 30, 48, 8, 4, '#b25a36');
    c.strokeStyle = '#efc7a3aa';
    c.lineWidth = 2;
    c.beginPath();
    for (const row of [5, 16, 27]) {
      c.moveTo(8, row);
      c.lineTo(52, row);
    }
    for (const [bx, row] of [
      [22, -5],
      [38, -5],
      [14, 5],
      [30, 5],
      [46, 5],
      [22, 16],
      [38, 16],
      [14, 27],
      [30, 27],
      [46, 27],
    ]) {
      c.moveTo(bx, row + 1);
      c.lineTo(bx, row + 10);
    }
    c.stroke();
    c.strokeStyle = '#5c2a1c';
    c.lineWidth = 2;
    c.beginPath();
    for (const row of [44, 50]) {
      c.moveTo(9, row);
      c.lineTo(51, row);
    }
    c.stroke();
    box(c, 9, -4, 18, 3, 1.5, '#f0a27a');
  } else {
    // Indestructible cut-stone pillar with a bevelled cap.
    box(c, 5, 1, 50, 53, 8, '#4d5660');
    box(c, 5, -6, 50, 45, 8, '#a1adb7');
    box(c, 11, -1, 38, 33, 5, '#8693a0');
    box(c, 11, -1, 38, 6, 3, '#c3ced6');
    c.strokeStyle = '#6c7884';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(14, 16);
    c.lineTo(46, 16);
    c.moveTo(30, 16);
    c.lineTo(30, 29);
    c.moveTo(20, 5);
    c.lineTo(20, 16);
    c.moveTo(40, 5);
    c.lineTo(40, 16);
    c.stroke();
    c.strokeStyle = '#3b434b';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(9, 47);
    c.lineTo(51, 47);
    c.moveTo(30, 40);
    c.lineTo(30, 53);
    c.stroke();
  }
  c.restore();
}

// The wall's shadow grows during its warning; in the last moments the wall
// itself drops into place (drawn by the game with depth sorting).
export function classicWarning(c, x, y, progress) {
  c.save();
  c.fillStyle = `rgba(10, 20, 14, ${0.15 + 0.45 * progress})`;
  c.beginPath();
  c.ellipse(x + 30, y + 34, 10 + 16 * progress, 6 + 10 * progress, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
// A wall dropping onto its tile: it accelerates like a falling weight while
// its shadow gathers on the ground below.
export function fallingWall(c, x, y, progress) {
  const drop = (1 - progress * progress) * 420;
  c.save();
  c.fillStyle = `rgba(10, 24, 12, ${0.15 + 0.4 * progress})`;
  c.beginPath();
  c.ellipse(x + 30, y + 44, 14 + 16 * progress, 5 + 6 * progress, 0, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = Math.min(1, progress * 4);
  classicBlock(c, x, y - drop, false);
  c.restore();
}

// The moment a wall lands: a ring of dust, stone chips thrown out and a
// short-lived crack around its base. `age` is seconds since impact.
export const WALL_IMPACT_SECONDS = 0.5;
export function wallImpact(c, x, y, age, seed) {
  const t = age / WALL_IMPACT_SECONDS,
    fade = 1 - t;
  c.save();
  c.translate(x + 30, y + 46);
  c.strokeStyle = `rgba(40, 30, 22, ${0.55 * fade})`;
  c.lineWidth = 2;
  c.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed;
    c.beginPath();
    c.moveTo(Math.cos(a) * 24, Math.sin(a) * 9);
    c.lineTo(Math.cos(a + 0.2) * 36, Math.sin(a + 0.2) * 14);
    c.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + seed * 1.7,
      reach = 20 + 34 * Math.sqrt(t);
    c.fillStyle = `rgba(214, 200, 176, ${0.7 * fade})`;
    c.beginPath();
    c.ellipse(
      Math.cos(a) * reach,
      Math.sin(a) * reach * 0.38 - 4,
      9 + 7 * t,
      6 + 4 * t,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed * 2.3,
      out = 16 + 46 * t;
    c.fillStyle = `rgba(128, 132, 140, ${fade})`;
    c.fillRect(Math.cos(a) * out - 2, Math.sin(a) * out * 0.4 - 30 * t * (1 - t) * 4 - 2, 5, 4);
  }
  c.restore();
}

// The field around and under the arena: mown stripes of grass.
export function classicSurface(c, w, h) {
  c.fillStyle = '#2f6331';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#346c36';
  for (let x = 0; x < w; x += 120) c.fillRect(x, 0, 60, h);
}

// A park around the pitch: mown stripes, a hedge border, round trees and
// flower beds, all in the cartoon style of the arena.
export function classicScenery() {
  let markup = '<rect width="1020" height="960" fill="#2f6331"/>';
  for (let i = 0; i < 9; i++)
    markup += `<rect x="${i * 120}" y="0" width="60" height="960" fill="#346c36"/>`;
  markup +=
    '<path d="M0 0H1020V960H0Z M100 140V820H920V140Z" fill="#1d3f2155" fill-rule="evenodd"/>' +
    '<rect x="78" y="118" width="864" height="724" rx="26" fill="none" stroke="#2a5a2b" stroke-width="34"/>' +
    '<rect x="78" y="118" width="864" height="724" rx="26" fill="none" stroke="#3f7f3a" stroke-width="24"/>' +
    '<rect x="78" y="112" width="864" height="724" rx="26" fill="none" stroke="#5aa04f" stroke-width="6" stroke-dasharray="3 14" stroke-linecap="round"/>';
  const tree = (x, y, r) =>
    `<ellipse cx="${x}" cy="${y + r * 0.95}" rx="${r * 0.9}" ry="${r * 0.3}" fill="#0f2a1466"/>` +
    `<rect x="${x - 5}" y="${y}" width="10" height="${r * 0.9}" rx="4" fill="#6b4a2e"/>` +
    `<circle cx="${x}" cy="${y - r * 0.2}" r="${r}" fill="#2f7a3a"/>` +
    `<circle cx="${x - r * 0.35}" cy="${y - r * 0.45}" r="${r * 0.55}" fill="#3f9246"/>` +
    `<circle cx="${x - r * 0.45}" cy="${y - r * 0.6}" r="${r * 0.18}" fill="#7cc66f"/>`;
  const flowers = (x, y) =>
    `<ellipse cx="${x}" cy="${y}" rx="34" ry="13" fill="#5a3d24"/><ellipse cx="${x}" cy="${y - 3}" rx="30" ry="10" fill="#6d4c2e"/>` +
    [-18, -6, 6, 18]
      .map(
        (dx, i) =>
          `<circle cx="${x + dx}" cy="${y - 5 + (i % 2) * 4}" r="5" fill="${['#ffd46d', '#f58fa4', '#fff4d6', '#b497f5'][i]}"/>`,
      )
      .join('');
  for (const [x, y, r] of [
    [44, 70, 30],
    [976, 76, 32],
    [40, 520, 26],
    [982, 430, 28],
    [50, 900, 30],
    [970, 896, 30],
  ])
    markup += tree(x, y, r);
  for (const [x, y] of [
    [300, 62],
    [720, 62],
    [300, 905],
    [720, 905],
  ])
    markup += flowers(x, y);
  return markup;
}
