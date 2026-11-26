// Wildgrove temple visuals: doors, their triggers, spike traps and the poison flood.
const WIDTH = 15;
const DOOR_COLORS = ['#e7c46a', '#8fd47a', '#7fe0d0']; // timed, plate, sensor
const origin = cell => [(cell % WIDTH) * 60, Math.floor(cell / WIDTH) * 60];
function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

// Carved symbols: an hourglass (timed), a leaf (plate) and an eye (sensor).
function emblem(c, kind, x, y, scale = 1, glow = false) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineJoin = c.lineCap = 'round';
  c.fillStyle = glow ? DOOR_COLORS[kind] : '#2b3a2c';
  c.strokeStyle = DOOR_COLORS[kind];
  c.lineWidth = 2.2;
  c.beginPath();
  if (kind === 0) {
    c.moveTo(-6, -8);
    c.lineTo(6, -8);
    c.lineTo(-6, 8);
    c.lineTo(6, 8);
    c.closePath();
  } else if (kind === 1) c.ellipse(0, 0, 9, 5, -0.6, 0, Math.PI * 2);
  else {
    c.moveTo(-10, 0);
    c.quadraticCurveTo(0, -9, 10, 0);
    c.quadraticCurveTo(0, 9, -10, 0);
  }
  c.fill();
  c.stroke();
  if (kind === 1) {
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-6, 4);
    c.lineTo(6, -4);
    c.stroke();
  } else if (kind === 2) {
    c.fillStyle = glow ? '#16302b' : DOOR_COLORS[2];
    c.beginPath();
    c.arc(0, 0, 3, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// A closed stone door at block height, drawn into the cached block rows.
export function templeDoor(c, x, y, kind) {
  c.save();
  c.translate(x, y);
  box(c, 5, 12, 50, 44, 8, '#101e2566');
  box(c, 4, -2, 13, 56, 4, '#3d4b37');
  box(c, 43, -2, 13, 56, 4, '#3d4b37');
  box(c, 4, -8, 13, 42, 4, '#7d8a63');
  box(c, 43, -8, 13, 42, 4, '#7d8a63');
  box(c, 15, 0, 30, 52, 3, '#2f3d2f');
  box(c, 15, -4, 30, 38, 3, '#5d6c4c');
  c.strokeStyle = '#46553c';
  c.lineWidth = 2;
  c.beginPath();
  for (const gy of [6, 26]) {
    c.moveTo(18, gy);
    c.lineTo(42, gy);
  }
  c.stroke();
  box(c, 2, -12, 56, 9, 4, '#9aa67a');
  emblem(c, kind, 30, 16, 0.85);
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
  for (const [cell, kind, trigger, toggleAt] of game.doors ?? []) {
    if (tileAt(cell) === 'hazard') continue;
    const [x, y] = origin(cell);
    const opened = tileAt(cell) === 'floor';
    if (opened) {
      // An open doorway leaves its posts as grooves in the floor.
      c.fillStyle = DOOR_COLORS[kind];
      c.globalAlpha = 0.75;
      c.fillRect(x + 3, y + 14, 5, 32);
      c.fillRect(x + 52, y + 14, 5, 32);
      c.globalAlpha = 1;
    }
    if (kind === 0 && toggleAt - game.time <= 1.5) {
      c.strokeStyle = opened ? '#ffd38d' : '#f3e19a';
      c.globalAlpha = 0.45 + 0.4 * Math.sin(time * 9) ** 2;
      c.lineWidth = 3;
      c.beginPath();
      c.roundRect(x + 3, y + 3, 54, 54, 7);
      c.stroke();
      c.globalAlpha = 1;
    }
    if (trigger < 0 || tileAt(trigger) !== 'floor') continue;
    const [tx, ty] = origin(trigger);
    if (kind === 1) {
      box(c, tx + 12, ty + 15, 36, 26, 12, opened ? '#4b6a3c' : '#3a4c33');
      box(c, tx + 14, ty + 14, 32, 22, 10, opened ? '#a3d17c' : '#86b56c');
    } else {
      c.fillStyle = '#2a3a3355';
      c.beginPath();
      c.ellipse(tx + 30, ty + 30, 16, 11, 0, 0, Math.PI * 2);
      c.fill();
    }
    emblem(c, kind, tx + 30, ty + 26, 0.9, opened);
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
