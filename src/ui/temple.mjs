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
// Flooded tiles sink out of the floor and reveal one continuous pool of
// murky poison water, slowly rippling, with bubbles rising and popping.
export function poisonPool(c, cells, time) {
  if (!cells.length) return;
  c.save();
  const region = new Path2D();
  for (const cell of cells) region.rect((cell % 15) * 60, Math.floor(cell / 15) * 60, 60, 60);
  c.clip(region);
  c.fillStyle = '#1e4f2a';
  c.fill(region);
  c.lineCap = 'round';
  c.lineWidth = 2;
  for (let row = 0; row < 26; row++) {
    const y = row * 30 + 10;
    c.strokeStyle = row % 2 ? '#3f8a3e66' : '#6cc45255';
    c.beginPath();
    for (let x = 0; x <= 900; x += 15) {
      const wave = y + Math.sin(x / 38 + time * 1.3 + row * 1.7) * 4;
      x ? c.lineTo(x, wave) : c.moveTo(x, wave);
    }
    c.stroke();
  }
  for (const cell of cells) {
    const x = (cell % 15) * 60,
      y = Math.floor(cell / 15) * 60;
    for (let i = 0; i < 2; i++) {
      const t = (time * 0.6 + cell * 0.37 + i * 0.5) % 1,
        bx = x + 16 + ((cell * 13 + i * 23) % 30),
        by = y + 18 + ((cell * 7 + i * 17) % 26);
      c.strokeStyle = `rgba(201, 245, 138, ${0.8 * (1 - t)})`;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(bx, by, 2 + t * 5, 0, Math.PI * 2);
      c.stroke();
    }
  }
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
