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
export function poisonWater(c, x, y) {
  c.save();
  c.translate(x, y);
  box(c, 1, 1, 58, 58, 8, '#14351c');
  box(c, 3, 6, 54, 51, 8, '#3fa33a');
  c.fillStyle = '#8fe85e88';
  c.beginPath();
  c.ellipse(20, 24, 12, 5, 0, 0, Math.PI * 2);
  c.ellipse(40, 40, 9, 4, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#e4ff9a';
  for (const [bx, by, r] of [
    [14, 40, 2.5],
    [44, 18, 2],
    [32, 32, 1.5],
  ]) {
    c.beginPath();
    c.arc(bx, by, r, 0, Math.PI * 2);
    c.fill();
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
