// Dunes arena: sandstone pillars, clay jars, a sand sea and the sandworm.
// Blocks share the common silhouette: top face y-6..39, front face to y+54.
function box(c, x, y, w, h, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

// Loose sand lies flat: a continuous dune surface with wind ripples, so the
// sandstone pillars and clay jars clearly stand up out of it.
export function dunesFloorTile(c, x, y, variant) {
  c.save();
  c.beginPath();
  c.rect(x, y, 60, 60);
  c.clip(); // Redrawing one tile must not touch its neighbours.
  c.fillStyle = variant % 2 ? '#dfbb80' : '#e2bf85';
  c.fillRect(x, y, 60, 60);
  c.lineCap = 'round';
  // Ripples follow world coordinates, so they continue from tile to tile.
  for (let row = 0; row < 3; row++) {
    const base = y + 10 + row * 20;
    const ripple = (dx, lift) => base + lift + Math.sin((x + dx) / 17 + base / 11) * 3;
    c.beginPath();
    for (let dx = 0; dx <= 60; dx += 6) {
      const ry = ripple(dx, 0);
      dx ? c.lineTo(x + dx, ry) : c.moveTo(x, ry);
    }
    c.strokeStyle = '#c99d62';
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    for (let dx = 0; dx <= 60; dx += 6) {
      const ry = ripple(dx, -2);
      dx ? c.lineTo(x + dx, ry) : c.moveTo(x, ry);
    }
    c.strokeStyle = '#f3dcab';
    c.lineWidth = 1.2;
    c.stroke();
  }
  if (variant % 5 === 0) {
    box(c, x + 40, y + 42, 6, 4, 2, '#a98257');
    box(c, x + 41, y + 42, 3, 1.5, 1, '#f1d9a8');
  }
  c.restore();
}
export const dunesRim = [
  [17, '#5c3f22aa'],
  [13, '#8a6234'],
  [10, '#ad8048'],
  [7, '#c99d62'],
];

// Sandstone pillar, or a painted amphora that breaks.
function amphora(c, variant) {
  c.fillStyle = '#4a2c1555';
  c.beginPath();
  c.ellipse(30, 51, 22, 6, 0, 0, Math.PI * 2);
  c.fill();
  const belly = new Path2D();
  belly.moveTo(19, 6);
  belly.bezierCurveTo(3, 12, 3, 43, 17, 52);
  belly.lineTo(43, 52);
  belly.bezierCurveTo(57, 43, 57, 12, 41, 6);
  belly.closePath();
  const shade = c.createLinearGradient(6, 0, 54, 0);
  shade.addColorStop(0, '#e59a5f');
  shade.addColorStop(0.45, '#c8763f');
  shade.addColorStop(1, '#8c4a25');
  c.fillStyle = shade;
  c.fill(belly);
  c.save();
  c.clip(belly);
  // A painted band with a cream zigzag; colours vary between jars.
  c.fillStyle = variant % 2 ? '#2f7d8e' : '#a8582a';
  c.fillRect(0, 22, 60, 11);
  c.strokeStyle = '#f2dcb0';
  c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i <= 10; i++) c.lineTo(4 + i * 5.2, i % 2 ? 25 : 30);
  c.stroke();
  c.fillStyle = '#6b351955';
  c.fillRect(0, 42, 60, 12);
  c.restore();
  c.strokeStyle = '#6b3519';
  c.lineWidth = 2;
  c.stroke(belly);
  c.fillStyle = '#ffe1b866';
  c.beginPath();
  c.ellipse(17, 20, 3.5, 8, 0.25, 0, Math.PI * 2);
  c.fill();
  // Handles, neck and rim.
  c.strokeStyle = '#9c5530';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(19, 1);
  c.quadraticCurveTo(9, 2, 13, 12);
  c.moveTo(41, 1);
  c.quadraticCurveTo(51, 2, 47, 12);
  c.stroke();
  box(c, 20, -4, 20, 12, 3, '#b2643a');
  box(c, 20, -4, 7, 12, 3, '#cf8550');
  // Rim as filled rings: an outline stroke would blend twice over a block behind.
  c.fillStyle = '#6b3519';
  c.beginPath();
  c.ellipse(30, -5, 14, 6, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#d98c55';
  c.beginPath();
  c.ellipse(30, -5, 12.5, 4.6, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#3b2010';
  c.beginPath();
  c.ellipse(30, -5, 8, 2.6, 0, 0, Math.PI * 2);
  c.fill();
}
export function dunesBlock(c, x, y, fragile, variant) {
  c.save();
  c.translate(x, y);
  if (fragile) amphora(c, variant);
  else {
    // Layered sandstone pillar, darker than the sand around it.
    box(c, 5, 12, 50, 44, 8, '#3a240f55');
    box(c, 5, 1, 50, 53, 9, '#6e4a28');
    box(c, 5, -6, 50, 45, 9, '#bd8a50');
    c.strokeStyle = '#9a6a3a';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(9, 12);
    c.quadraticCurveTo(30, 6, 51, 13);
    c.moveTo(9, 25);
    c.quadraticCurveTo(30, 20, 51, 27);
    c.stroke();
    box(c, 10, -3, 22, 4, 2, '#e2b77d');
    c.strokeStyle = '#4f3219';
    c.beginPath();
    c.moveTo(12, 46);
    c.quadraticCurveTo(30, 42, 48, 47);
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

// Deep, shaded sand around the island and inside pits, slowly swirling.
export function dunesSurface(c, w, h, time) {
  c.fillStyle = '#7a532d';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#8d6337';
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
function sandSpray(c, x, y, t, seed) {
  if (t <= 0 || t >= 1) return;
  c.save();
  c.globalAlpha = 1 - t;
  c.fillStyle = '#e8c78d';
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI * (0.1 + 0.8 * ((i * 0.37 + seed) % 1));
    const d = 6 + 26 * t;
    c.beginPath();
    c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 + 30 * t * t, 3 - 1.5 * t, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
function burrow(c, x, y, open) {
  c.fillStyle = `rgba(165, 120, 70, ${0.8 * open})`;
  c.beginPath();
  c.ellipse(x, y + 4, 21 * open, 9 * open, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = `rgba(70, 42, 18, ${0.9 * open})`;
  c.beginPath();
  c.ellipse(x, y + 4, 14 * open, 5.5 * open, 0, 0, Math.PI * 2);
  c.fill();
}
// Matches WormBody in the engine: the surfaced body is deadly where it is drawn.
const WORM_LENGTH = 2.3,
  WORM_SEGMENTS = 10;
// The underground worm shows as a travelling hump of churned sand.
function sandHump(c, x, y, horizontal, time) {
  c.save();
  c.fillStyle = '#b98d56aa';
  c.beginPath();
  c.ellipse(x, y + 8, horizontal ? 20 : 13, horizontal ? 8 : 11, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#e9cb94';
  c.beginPath();
  c.ellipse(x, y + 4, horizontal ? 15 : 10, horizontal ? 6 : 8, 0, Math.PI, 0);
  c.fill();
  c.fillStyle = '#f4dcaa';
  for (let i = 0; i < 3; i++) {
    const a = time * 9 + i * 2.1;
    c.beginPath();
    c.arc(x + Math.cos(a) * 9, y + 2 - Math.abs(Math.sin(a)) * 6, 1.8, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
// Path geometry of a blast worm: s = 0 is the first tile it crosses, in tiles
// along its travel direction; `start` and `end` are just outside the arena.
function wormPath(worm) {
  const dirX = [0, 1, 0, -1][worm.direction],
    dirY = [-1, 0, 1, 0][worm.direction];
  const cx = worm.cells[1] % 15,
    cy = Math.floor(worm.cells[1] / 15);
  const along = dirX ? cx : cy,
    size = dirX ? 15 : 13,
    forward = dirX || dirY;
  const start = forward > 0 ? -along : along + 1 - size,
    end = forward > 0 ? size - along + 1 : along + 2;
  const point = s => [(cx - dirX + dirX * s) * 60 + 30, (cy - dirY + dirY * s) * 60 + 30];
  return { dirX, dirY, start, end, point };
}
export const wormHead = (worm, now, step) => (now - worm.at) / step - 0.5;
// True once the worm has tunnelled off the far side of the arena.
export function wormGone(worm, now, step) {
  return wormHead(worm, now, step) - WORM_LENGTH > wormPath(worm).end;
}
// A blast's sandworm (state: cells, direction, born, at; step: seconds per
// tile). A hump tunnels in from the arena edge, the worm arcs out of one
// burrow across three tiles, dives into a second and tunnels away.
// Ground parts (hump, ripples, burrows, segment shadows) are painted at once,
// on the floor; the body is scheduled with `at(depth, paint)` so it is sorted
// with blocks and players by where it stands.
export function blastWorm(c, worm, now, step, at) {
  const { dirX, dirY, start, end, point } = wormPath(worm);
  const entry = -0.75,
    exit = 2.75;
  const head = wormHead(worm, now, step);
  if (head < entry) {
    // Approach: the hump reaches the entry just as the head breaks out.
    const p = Math.min(1, Math.max(0, (now - worm.born) / (worm.at - worm.born - step / 4)));
    sandHump(c, ...point(start + (entry - start) * p), !!dirX, now);
    c.save();
    c.strokeStyle = `rgba(110, 72, 34, ${0.2 + 0.35 * p})`;
    c.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const [x, y] = point(i);
      const r = (((now * 1.8 + i * 0.3) % 1) + 1) % 1;
      c.beginPath();
      c.ellipse(x, y + 6, 8 + 16 * r, 4 + 7 * r, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
    return;
  }
  // Departure: the head runs on underground toward the far edge.
  if (head > exit && head < end + 0.5) sandHump(c, ...point(head), !!dirX, now);
  const tail = head - WORM_LENGTH;
  const around = (s, edge) => Math.max(0, 1 - Math.abs(s - edge) / 1.2);
  const entryOpen = Math.max(around(head, entry), tail < entry && head > entry ? 1 : 0);
  const exitOpen = Math.max(around(head, exit), tail < exit && head > exit ? 1 : 0);
  burrow(c, ...point(entry), Math.min(1, entryOpen));
  burrow(c, ...point(exit), Math.min(1, exitOpen));
  // A north-south arch rises toward the viewer, so it is lower but its high
  // segments look larger.
  const height = dirY ? 20 : 34;
  const lift = s => Math.sin((Math.PI * (s - entry)) / (exit - entry)) * height;
  for (let k = WORM_SEGMENTS; k >= 0; k--) {
    const s = head - (k / WORM_SEGMENTS) * WORM_LENGTH;
    if (s < entry || s > exit) continue;
    const [x, y] = point(s);
    const h = lift(s),
      r = (15 - k * 0.6) * (1 + (dirY ? 0.35 : 0.1) * (h / height));
    c.fillStyle = `rgba(60, 36, 14, ${0.25 * (h / height)})`;
    c.beginPath();
    c.ellipse(x, y + 10, r, r * 0.4, 0, 0, Math.PI * 2);
    c.fill();
    at(y + 3, () => wormSegment(c, x, y - h, r, k, dirX, dirY));
  }
  const seed = (worm.cells[1] % 7) / 7;
  const [ex, ey] = point(entry),
    [xx, xy] = point(exit);
  at(ey + 4, () => sandSpray(c, ex, ey, (head - entry) / 0.9, seed));
  at(xy + 4, () => sandSpray(c, xx, xy, (tail - exit + 0.4) / 0.9, seed + 0.3));
}
function wormSegment(c, x, y, r, k, dirX, dirY) {
  c.save();
  c.fillStyle = k % 2 ? '#c48a58' : '#d59d68';
  c.strokeStyle = '#6e4322';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  if (k) {
    c.strokeStyle = '#efc795';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x, y, r - 4, Math.PI * 1.1, Math.PI * 1.6);
    c.stroke();
  } else {
    // The head: a round, toothed mouth turned toward the direction of travel.
    const mx = x + dirX * 5,
      my = y + dirY * 4;
    c.fillStyle = '#5c1d18';
    c.beginPath();
    c.arc(mx, my, 9.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f7ead0';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.beginPath();
      c.moveTo(mx + Math.cos(a) * 9.5, my + Math.sin(a) * 9.5);
      c.lineTo(mx + Math.cos(a + 0.2) * 5, my + Math.sin(a + 0.2) * 5);
      c.lineTo(mx + Math.cos(a + 0.4) * 9.5, my + Math.sin(a + 0.4) * 9.5);
      c.fill();
    }
  }
  c.restore();
}

// The final hazard: a giant worm bursts up under a chunk of the arena, bites
// and drags it down. `cells` are the tiles swallowed together.
// The cave-in is painted on the floor at once; the worm itself is scheduled
// with `at` at the chunk's ground position.
export function giantWormBite(c, cells, age, at) {
  const t = age / 1.2;
  if (t >= 1) return;
  const xs = cells.map(cell => (cell % 15) * 60 + 30),
    ys = cells.map(cell => Math.floor(cell / 15) * 60 + 30);
  const x = xs.reduce((a, b) => a + b) / xs.length,
    y = ys.reduce((a, b) => a + b) / ys.length;
  const R = Math.min(72, 26 + Math.sqrt(cells.length) * 13);
  const rise = t < 0.35 ? t / 0.35 : t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
  const bite = t < 0.3 ? 1 : t < 0.5 ? 1 - (t - 0.3) / 0.2 : 0;
  c.save();
  // Sand caves in around the bite.
  c.globalAlpha = Math.min(1, (1 - t) * 3);
  c.fillStyle = '#6b4623aa';
  c.beginPath();
  c.ellipse(x, y + 8, R * (0.6 + 0.5 * Math.min(1, t * 3)), R * 0.42, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
  at(y + 6, () => {
    c.save();
    // One shaded body column rising out of the sand, ringed with segments,
    // with the toothed mouth on top.
    const W = R * 1.45,
      lift = rise * R * 1.7,
      sway = Math.sin(age * 9) * 4 * rise;
    c.translate(x, y + 6);
    c.beginPath();
    c.rect(-W, -lift - W, W * 2, lift + W);
    c.clip(); // Nothing of the worm shows below the sand line.
    const skin = c.createLinearGradient(-W / 2, 0, W / 2, 0);
    skin.addColorStop(0, '#e2ab74');
    skin.addColorStop(0.55, '#c48a58');
    skin.addColorStop(1, '#8e5c33');
    c.fillStyle = skin;
    c.strokeStyle = '#6e4322';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-W / 2, 4);
    c.quadraticCurveTo(-W / 2 + sway, -lift / 2, -W / 2 + sway, -lift);
    c.lineTo(W / 2 + sway, -lift);
    c.quadraticCurveTo(W / 2 + sway, -lift / 2, W / 2, 4);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = '#a06c40';
    c.lineWidth = 2;
    for (let ring = 16; ring < lift; ring += 18) {
      const k = sway * (ring / lift);
      c.beginPath();
      c.ellipse(k, -ring, W / 2 - 2, W * 0.14, 0, 0.15, Math.PI - 0.15);
      c.stroke();
    }
    const open = 0.3 + 0.7 * bite,
      mx = sway,
      my = -lift;
    c.fillStyle = '#e0a874';
    c.strokeStyle = '#6e4322';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(mx, my, W / 2, W * 0.3, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    const rx = (W / 2 - 6) * open,
      ry = (W * 0.3 - 4) * open;
    c.fillStyle = '#4f1714';
    c.beginPath();
    c.ellipse(mx, my, rx, ry, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f7ead0';
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      c.beginPath();
      c.moveTo(mx + Math.cos(a) * rx, my + Math.sin(a) * ry);
      c.lineTo(mx + Math.cos(a + 0.22) * rx * 0.55, my + Math.sin(a + 0.22) * ry * 0.55);
      c.lineTo(mx + Math.cos(a + 0.45) * rx, my + Math.sin(a + 0.45) * ry);
      c.fill();
    }
    c.restore();
    sandSpray(c, x - R * 0.5, y, t * 2, 0.2);
    sandSpray(c, x + R * 0.5, y, t * 2 - 0.1, 0.7);
  });
}

// A high-tech plasma charge: a dark alloy shell with a glowing blue core and
// a ring that pulses faster as the fuse runs out.
export function plasmaBomb(c, x, y, color, remaining, fuse, age, time) {
  const pop = Math.min(1, age / 0.18);
  const scale = pop < 1 ? 0.55 + 0.45 * pop + Math.sin(pop * Math.PI) * 0.16 : 1;
  const urgency = 1 - remaining / fuse;
  const pulse = 0.5 + 0.5 * Math.sin(time * (6 + 26 * urgency));
  c.save();
  c.translate(x, y);
  c.fillStyle = '#2a1a0c55';
  c.beginPath();
  c.ellipse(0, 16, 16, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.scale(scale, scale);
  c.fillStyle = `rgba(90, 200, 255, ${0.15 + 0.2 * pulse})`;
  c.beginPath();
  c.arc(0, 0, 23, 0, Math.PI * 2);
  c.fill();
  const shell = c.createLinearGradient(-16, -16, 16, 16);
  shell.addColorStop(0, '#7d8c99');
  shell.addColorStop(0.5, '#3a4652');
  shell.addColorStop(1, '#1b232b');
  c.fillStyle = shell;
  c.beginPath();
  c.arc(0, 0, 16, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#11181e';
  c.lineWidth = 2;
  c.stroke();
  // Fins and a short antenna.
  box(c, -3, -23, 6, 8, 2, '#5b6874');
  box(c, -1, -27, 2, 5, 1, '#9fb0bd');
  c.fillStyle = `rgba(160, 240, 255, ${0.5 + 0.5 * pulse})`;
  c.beginPath();
  c.arc(0, -28, 2.5, 0, Math.PI * 2);
  c.fill();
  // Equator band and core window.
  c.strokeStyle = `rgba(86, 220, 255, ${0.55 + 0.45 * pulse})`;
  c.lineWidth = 3;
  c.beginPath();
  c.ellipse(0, 3, 15.5, 4.5, 0, 0, Math.PI);
  c.stroke();
  const core = c.createRadialGradient(-1, -3, 1, 0, -2, 8);
  core.addColorStop(0, '#f4feff');
  core.addColorStop(0.5, '#5fd6ff');
  core.addColorStop(1, '#1673b8');
  c.fillStyle = core;
  c.beginPath();
  c.arc(0, -2, 7, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#a3b3bf';
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(-3, -4, 11, 3.5, 4.4);
  c.stroke();
  // The fuse ring in the owner's colour, as on every bomb.
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * remaining) / fuse);
  c.stroke();
  c.fillStyle = '#0d2533';
  c.font = 'bold 9px system-ui';
  c.textAlign = 'center';
  c.fillText(remaining.toFixed(1), 0, 1);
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
