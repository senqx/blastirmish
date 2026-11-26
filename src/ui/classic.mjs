// Classic arena: a grass field, stone pillars, brick blocks and falling walls.
// Blocks share the common silhouette: top face y-6..39, front face to y+54.
function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

export const classicFloor = {
  '#182022': '#1d4426',
  '#273032': '#3c8640',
  '#20292c': '#2e6a35',
  '#303a3b': '#55a64b',
  '#343e3f': '#62b356',
  '#68736c66': '#d4f5ae55',
  '#4c5955': '#7cc164',
};

export function classicBlock(c, x, y, fragile) {
  c.save();
  c.translate(x, y);
  box(c, 5, 12, 50, 44, 8, '#0f1d1266');
  if (fragile) {
    // Breakable brick block.
    box(c, 6, 1, 48, 53, 6, '#7a3d2a');
    box(c, 6, -6, 48, 44, 6, '#c8673f');
    c.strokeStyle = '#8f4630';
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
    box(c, 9, -4, 18, 3, 1.5, '#f0a27a');
  } else {
    // Indestructible stone pillar with a bevelled top.
    box(c, 5, 1, 50, 53, 8, '#4d5660');
    box(c, 5, -6, 50, 45, 8, '#97a3ae');
    box(c, 11, -1, 38, 33, 5, '#7d8994');
    box(c, 11, -1, 38, 6, 3, '#b8c3cc');
    box(c, 13, 42, 34, 4, 2, '#3b434b');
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
export function fallingWall(c, x, y, progress) {
  const drop = (1 - progress) ** 2 * 320;
  c.save();
  c.globalAlpha = Math.min(1, progress * 3);
  classicBlock(c, x, y - drop, false);
  c.restore();
}

export function classicSurface(c, w, h) {
  c.fillStyle = '#16301c';
  c.fillRect(0, 0, w, h);
}

// A tidy sports field: striped grass with a white boundary line.
export function classicScenery() {
  let markup = '<rect width="1020" height="960" fill="#2c5a31"/>';
  for (let i = 0; i < 12; i++)
    markup += `<rect x="${i * 85}" y="0" width="42" height="960" fill="#336839"/>`;
  markup +=
    '<path d="M0 0H1020V960H0Z M115 155V805H905V155Z" fill="#00000022" fill-rule="evenodd"/>' +
    '<rect x="88" y="128" width="844" height="704" rx="18" fill="none" stroke="#e9f5dd" stroke-width="6" opacity=".7"/>';
  for (let i = 0; i < 10; i++) {
    const x = 120 + i * 88;
    markup += `<circle cx="${x}" cy="62" r="14" fill="${['#5dd9c0', '#f4b565', '#b497f5', '#ee879f'][i % 4]}" opacity=".55"/><circle cx="${x + 30}" cy="900" r="14" fill="${['#ee879f', '#5dd9c0', '#f4b565', '#b497f5'][i % 4]}" opacity=".55"/>`;
  }
  return markup;
}

export const classicIcon = `
  <path d="M20 88 32 30h96l12 58Z" fill="#3c8640"/>
  <path d="M20 88h120v8H20Z" fill="#1d4426"/>
  <path d="M40 40h16v14H40ZM72 40h16v14H72ZM104 40h16v14h-16ZM40 64h16v14H40ZM104 64h16v14h-16Z" fill="#97a3ae"/>
  <path d="M40 54h16v4H40ZM72 54h16v4H72ZM104 54h16v4h-16ZM40 78h16v4H40ZM104 78h16v4h-16Z" fill="#4d5660"/>
  <path d="M56 40h16v14H56ZM88 64h16v14H88Z" fill="#c8673f"/>
  <path d="M56 54h16v4H56ZM88 78h16v4H88Z" fill="#7a3d2a"/>
  <circle cx="72" cy="70" r="9" fill="#2a3140"/><circle cx="69" cy="67" r="2.5" fill="#cfd9ea"/>
  <path d="M76 62q4-8 10-6" fill="none" stroke="#e0b06a" stroke-width="2"/><circle cx="87" cy="55" r="2.5" fill="#ffd36b"/>
  <path d="M34 20h20v8H34Z" fill="#97a3ae"/><path d="M34 28h20v3H34Z" fill="#4d5660"/>
  <path d="M44 4v12M40 12l4 5 4-5" stroke="#f4efe6" stroke-width="2" fill="none"/>`;
