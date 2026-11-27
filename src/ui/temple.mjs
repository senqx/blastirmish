import { cellsPath } from './depth.mjs';
// Wildgrove temple visuals: one-way doors, spike traps and the poison flood.
const WIDTH = 15;
const ARROW = '#e7c46a';
const origin = cell => [(cell % WIDTH) * 60, Math.floor(cell / WIDTH) * 60];
// Direction a one-way door lets players through: from its trigger side onward.
export const doorDirection = (cell, trigger) => [
  Math.sign((cell % WIDTH) - (trigger % WIDTH)),
  Math.sign(Math.floor(cell / WIDTH) - Math.floor(trigger / WIDTH)),
];
function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
function arrow(c, x, y, [dx, dy], size, fill) {
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(dy, dx));
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(size, 0);
  c.lineTo(-size * 0.6, -size * 0.8);
  c.lineTo(-size * 0.25, 0);
  c.lineTo(-size * 0.6, size * 0.8);
  c.closePath();
  c.fill();
  c.restore();
}

// A closed one-way stone door at block height, drawn into the cached block rows.
export function templeDoor(c, x, y, direction) {
  c.save();
  c.translate(x, y);
  box(c, 5, 12, 50, 44, 8, '#101e2566');
  box(c, 6, 1, 48, 53, 6, '#2f3d2f');
  box(c, 6, -6, 48, 44, 6, '#6a7957');
  box(c, 11, -1, 38, 34, 4, '#56664a');
  arrow(c, 30, 16, direction, 11, ARROW);
  c.restore();
}

// Murky poison water: cached for flooded tiles and faded in for warned ones.
// Poison water seeping over a tile that floods next: a spreading sheen.
export function poisonSeep(c, x, y, progress) {
  c.save();
  c.globalAlpha = 0.25 + 0.55 * progress;
  c.fillStyle = '#5fbf4a';
  c.beginPath();
  c.ellipse(x + 30, y + 26, 8 + 18 * progress, 5 + 13 * progress, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#c9f58a';
  c.beginPath();
  c.ellipse(x + 24, y + 22, 3 + 6 * progress, 1.5 + 2 * progress, -0.3, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
// Poison water lies ON the floor as one connected, rounded sheet with a wet
// rim and a little thickness at its lower edge. A newly flooded tile fills
// from the side the water came from. `births` maps cell -> time it flooded.
const FILL_SECONDS = 0.6;
export function poisonPool(c, game, births, time) {
  const hazard = (x, y) => game.tile(x, y) === 'hazard';
  const settled = (x, y) =>
    hazard(x, y) && !(time - (births.get(y * 15 + x) ?? -Infinity) < FILL_SECONDS);
  const sheet = new Path2D(cellsPath(settled, 20));
  // Filling tiles: a rounded tongue growing from a flooded neighbour.
  for (const [cell, born] of births) {
    const age = time - born,
      x = cell % 15,
      y = Math.floor(cell / 15);
    if (age >= FILL_SECONDS || !hazard(x, y)) continue;
    const p = 1 - (1 - age / FILL_SECONDS) ** 2,
      grow = 60 * p,
      px = x * 60,
      py = y * 60;
    const from = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ].find(([dx, dy]) => settled(x + dx, y + dy));
    if (!from) sheet.roundRect(px + 30 - grow / 2, py + 30 - grow / 2, grow, grow, 20);
    else if (from[0])
      sheet.roundRect(from[0] < 0 ? px - 10 : px + 70 - grow - 10, py + 4, grow + 10, 52, 20);
    else sheet.roundRect(px + 4, from[1] < 0 ? py - 10 : py + 70 - grow - 10, 52, grow + 10, 20);
  }
  c.save();
  c.translate(0, 3);
  c.fillStyle = '#0f2c18cc';
  c.fill(sheet, 'nonzero'); // Thickness, seen along the lower edges.
  c.restore();
  // The wet rim is stroked first; the sheet then covers its inner half and
  // every seam between flooded tiles, so only the outer edge stays visible.
  c.strokeStyle = '#a6ec7cbb';
  c.lineWidth = 4;
  c.stroke(sheet);
  c.save();
  c.fillStyle = '#2b6a34';
  c.fill(sheet, 'nonzero');
  c.clip(sheet, 'nonzero');
  c.lineCap = 'round';
  c.lineWidth = 2;
  for (let row = 0; row < 26; row++) {
    const y = row * 30 + 10;
    c.strokeStyle = row % 2 ? '#4f9a4766' : '#7fd05e55';
    c.beginPath();
    for (let x = 0; x <= 900; x += 15) {
      const wave = y + Math.sin(x / 38 + time * 1.3 + row * 1.7) * 4;
      x ? c.lineTo(x, wave) : c.moveTo(x, wave);
    }
    c.stroke();
  }
  game.grid.forEach((cells, y) =>
    cells.forEach((tile, x) => {
      if (tile !== 'hazard') return;
      const cell = y * 15 + x;
      for (let i = 0; i < 2; i++) {
        const t = (time * 0.6 + cell * 0.37 + i * 0.5) % 1,
          bx = x * 60 + 16 + ((cell * 13 + i * 23) % 30),
          by = y * 60 + 18 + ((cell * 7 + i * 17) % 26);
        c.strokeStyle = `rgba(201, 245, 138, ${0.8 * (1 - t)})`;
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(bx, by, 2 + t * 5, 0, Math.PI * 2);
        c.stroke();
      }
    }),
  );
  c.restore();
}

// state: 0 lowered, 1 rising (warning), 2 raised (lethal).
function spikeTrap(c, x, y, state, time) {
  c.save();
  c.translate(x, y);
  box(c, 8, 8, 44, 44, 6, '#2b3330');
  box(c, 10, 9, 40, 40, 5, '#4b5650');
  const shake = state === 1 ? Math.sin(time * 60) * 0.8 : 0;
  const height = [0, 6, 20][state];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 3; col++) {
      const px = 18 + col * 12 + shake,
        py = 20 + row * 12;
      c.fillStyle = '#1a201e';
      c.beginPath();
      c.arc(px, py, 3, 0, Math.PI * 2);
      c.fill();
      if (!height) continue;
      c.fillStyle = state === 2 ? '#d9dfd6' : '#a9b2ac';
      c.beginPath();
      c.moveTo(px - 3.5, py);
      c.lineTo(px, py - height);
      c.lineTo(px + 3.5, py);
      c.closePath();
      c.fill();
    }
  if (state === 1) {
    c.strokeStyle = '#ff8c5a';
    c.globalAlpha = 0.45 + 0.35 * Math.sin(time * 14) ** 2;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(7, 7, 46, 46, 7);
    c.stroke();
  }
  c.restore();
}

// Floor-level temple mechanisms, redrawn every frame.
export function drawTempleFloor(c, game, time) {
  const tileAt = cell => game.tile(cell % WIDTH, Math.floor(cell / WIDTH));
  for (const [cell, trigger] of game.doors ?? []) {
    if (tileAt(cell) !== 'floor') continue;
    // An open doorway keeps a faint arrow so its direction stays readable.
    const [x, y] = origin(cell);
    c.globalAlpha = 0.55;
    arrow(c, x + 30, y + 30, doorDirection(cell, trigger), 10, ARROW);
    c.globalAlpha = 1;
  }
  for (const [cell, state] of game.spikes ?? []) {
    if (tileAt(cell) !== 'floor') continue;
    const [x, y] = origin(cell);
    spikeTrap(c, x, y, state, time);
  }
  // A slow sheen keeps the flood alive without repainting the terrain cache.
  c.fillStyle = '#efffb055';
  for (let y = 0; y < game.grid.length; y++)
    for (let x = 0; x < WIDTH; x++) {
      if (game.tile(x, y) !== 'hazard') continue;
      const t = time * 0.7 + x * 0.37 + y * 0.53;
      c.beginPath();
      c.ellipse(
        x * 60 + 30 + Math.sin(t) * 12,
        y * 60 + 30 + Math.cos(t * 1.3) * 8,
        9,
        3,
        0,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
}
