import { drawTempleFloor, poisonSeep } from './temple.mjs';
import { classicBlock, classicScenery, classicSurface, classicWarning } from './classic.mjs';
import { dunesBlock, dunesScenery, dunesSurface, dunesWarning } from './dunes.mjs';
import { floorTile, TRAIL_SECONDS } from './visuals.mjs';
// Shared geometry and theme accents; gameplay mechanisms come from C++ snapshots.
export function arenaSurface(c, w, h, time, theme) {
  if (theme === 'classic') return classicSurface(c, w, h);
  if (theme === 'desert') return dunesSurface(c, w, h, time);
  const ice = theme === 'ice';
  if (theme === 'lab') {
    c.fillStyle = '#101528';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#8ca8de55';
    for (let i = 0; i < 45; i++) {
      const x = (i * 173) % w,
        y = (i * 239) % h;
      c.beginPath();
      c.arc(x, y, 1 + Math.sin(time * 0.5 + i) * 0.3, 0, Math.PI * 2);
      c.fill();
    }
    return;
  }
  const gradient = c.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, ice ? '#143a5d' : '#1c5460');
  gradient.addColorStop(0.5, ice ? '#20618a' : '#276b70');
  gradient.addColorStop(1, '#112b3e');
  c.fillStyle = gradient;
  c.fillRect(0, 0, w, h);
  c.lineWidth = ice ? 2 : 3;
  for (let row = 0; row < 15; row++) {
    c.strokeStyle = ice ? '#91daed35' : '#78c6b432';
    c.beginPath();
    for (let x = 0; x <= w; x += 20) {
      const y = row * 67 + Math.sin(x / 90 + time * 0.6 + row) * 7;
      x ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.stroke();
  }
  if (ice) {
    c.fillStyle = '#c0edf044';
    for (let i = 0; i < 24; i++) {
      const x = (i * 137 + Math.sin(time * 0.3 + i) * 9) % w,
        y = (i * 193) % h;
      c.beginPath();
      c.roundRect(x, y, 16, 6, 3);
      c.fill();
    }
  }
}
export function arenaScenery(theme, frame) {
  frame.querySelector('.theme-scenery')?.remove();
  if (theme === 'volcano') return;
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 1020 960');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('theme-scenery');
  if (theme === 'classic' || theme === 'desert') {
    svg.innerHTML = theme === 'classic' ? classicScenery() : dunesScenery();
    frame.append(svg);
    return;
  }
  let markup = '';
  const colors =
    theme === 'jungle'
      ? ['#122e26', '#29533c']
      : theme === 'ice'
        ? ['#15344c', '#b6dbe8']
        : ['#142631', '#40535b'];
  markup += `<path d="M0 0H1020V960H0Z M115 155V805H905V155Z" fill="${colors[0]}" fill-rule="evenodd"/>`;
  if (theme === 'jungle') {
    for (let i = 0; i < 28; i++) {
      const x = (i * 181) % 1020,
        y = i % 2 ? 900 : 55;
      markup += `<path d="M${x} ${y + 70}l-8-75 20-10 12 85" fill="#624d32"/><ellipse cx="${x}" cy="${y}" rx="65" ry="40" fill="${i % 2 ? '#386e44' : '#244f36'}"/>`;
    }
    markup +=
      '<path d="M75 150Q35 480 75 800M945 150Q990 480 945 800" fill="none" stroke="#346a43" stroke-width="55"/>';
  } else if (theme === 'ice') {
    markup = '<rect width="1020" height="960" fill="#15364c"/>';
    for (let i = 0; i < 20; i++) {
      const x = (i * 167) % 1020,
        y = i % 2 ? 875 + (i % 3) * 15 : 35 + (i % 3) * 15;
      markup += `<path d="M${x} ${y}l25-8 34 7-9 13-38 2Z" fill="#85b9cb"/><path d="M${x + 3} ${y - 1}l22-6 27 6-7 5-33 2Z" fill="#d4edf1"/>`;
    }
  } else {
    markup +=
      '<path d="M55 145H100V820H55Z M920 145H965V820H920Z M100 110H920V150H100Z M100 820H920V870H100Z" fill="#455a64"/>';
    for (let i = 0; i < 18; i++)
      markup += `<path d="M${110 + i * 45} 112l20 35h18l-20-35Z M${110 + i * 45} 825l20 40h18l-20-40Z" fill="#e0b85b"/>`;
  }

  if (theme === 'jungle') {
    for (let i = 0; i < 18; i++) {
      const x = 55 + i * 53,
        y = i % 2 ? 43 : 856;
      markup += `<path d="M${x} ${y + 45}q-20-42 7-54q35 3 14 54" fill="#31634a" stroke="#61966b" stroke-width="3"/><path d="M${x + 8} ${y + 39}v-38" stroke="#203c32" stroke-width="3"/>`;
    }
    markup +=
      '<path d="M40 140Q120 180 50 300T45 610M980 160Q900 230 980 330T985 650" fill="none" stroke="#688146" stroke-width="10"/>';
  } else if (theme === 'ice') {
    for (let i = 0; i < 10; i++)
      markup += `<path d="M${50 + i * 95} 925q22 5 45 0M${45 + i * 98} 22q20 4 39 0" fill="none" stroke="#7ab6ce44" stroke-width="2"/>`;
  } else {
    markup =
      '<defs><linearGradient id="lab-wall" x2="0" y2="1"><stop stop-color="#6d849b"/><stop offset="1" stop-color="#344960"/></linearGradient></defs>';
    markup +=
      '<path d="M20 920V35H1000V920H910V160H110V920Z" fill="#1c2d43"/><path d="M42 903V61H977V903H926V131H94V903Z" fill="url(#lab-wall)"/><path d="M94 131H926L955 101H65Z" fill="#a1b6c3"/><path d="M94 131V877L67 903V101Z" fill="#607a90"/><path d="M926 131V877L953 903V101Z" fill="#354c65"/><path d="M95 884H925L953 908H67Z" fill="#879fae"/>';
    // Windows, overhead strip lights, wall cabinets and a service corridor stay outside the arena.
    for (let i = 0; i < 6; i++) {
      const x = 155 + i * 121;
      markup += `<rect x="${x}" y="39" width="95" height="46" rx="7" fill="#21364c"/><rect x="${x + 6}" y="${45}" width="83" height="33" rx="4" fill="#597c93"/><path d="M${x + 6} 67l25-20h17l-25 20M${x + 50} 73l26-21" fill="none" stroke="#aed9df66" stroke-width="4"/><path d="M${x + 47} 43v39" stroke="#293f56" stroke-width="4"/><rect x="${x + 10}" y="106" width="73" height="6" rx="3" fill="#d2f0ed"/>`;
    }
    for (const x of [25, 943])
      for (const y of [215, 460, 700]) {
        markup += `<rect x="${x}" y="${y}" width="53" height="104" rx="8" fill="#243b54"/><rect x="${x + 5}" y="${y + 5}" width="43" height="65" rx="5" fill="#89a8b8"/><rect x="${x + 8}" y="${y + 9}" width="37" height="53" rx="3" fill="#466078"/>`;
        for (let j = 0; j < 3; j++)
          markup += `<path d="M${x + 14 + j * 11} ${y + 23}v28" stroke="${j % 2 ? '#a5bd98' : '#8dded5'}" stroke-width="6"/><path d="M${x + 12 + j * 11} ${y + 21}h5" stroke="#d0e5e8" stroke-width="3"/>`;
        markup += `<path d="M${x + 10} ${y + 78}h33m-33 8h33m-33 8h33" stroke="#6889a2" stroke-width="3"/>`;
      }
    markup +=
      '<path d="M15 135V885M1006 135V885" stroke="#7890a4" stroke-width="9"/><path d="M15 155h15m-15 175h15m-15 175h15m-15 175h15M991 155h15m-15 175h15m-15 175h15m-15 175h15" stroke="#bbd4dd" stroke-width="5"/>';
    for (let i = 0; i < 7; i++) {
      const x = 150 + i * 107;
      markup += `<rect x="${x}" y="919" width="84" height="26" rx="5" fill="#3c5570"/><path d="M${x + 9} 928h64m-64 9h40" stroke="#91b1c3" stroke-width="3"/>`;
    }
  }
  svg.innerHTML = markup;
  frame.append(svg);
}
export function drawMechanisms(c, game, time) {
  const belts = new Map(game.conveyors ?? []);
  for (const [cell, d] of belts) {
    const x = (cell % 15) * 60,
      y = Math.floor(cell / 15) * 60;
    const left = cell % 15 > 0 && belts.get(cell - 1) === d,
      right = cell % 15 < 14 && belts.get(cell + 1) === d;
    const x0 = left ? 0 : 5,
      x1 = right ? 60 : 55;
    c.save();
    c.fillStyle = '#1a293e';
    c.fillRect(x + x0, y + 7, x1 - x0, 39);
    c.strokeStyle = '#7898b2';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + x0, y + 7);
    c.lineTo(x + x1, y + 7);
    c.moveTo(x + x0, y + 46);
    c.lineTo(x + x1, y + 46);
    c.stroke();
    c.save();
    c.beginPath();
    c.rect(x + x0, y + 9, x1 - x0, 35);
    c.clip();
    c.strokeStyle = '#58758d';
    for (let i = -1; i < 6; i++) {
      const at = i * 12 + ((time * (d === 1 ? 19 : -19)) % 12);
      c.beginPath();
      c.moveTo(x + at, y + 9);
      c.lineTo(x + at, y + 44);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = '#88e3dd';
    c.lineWidth = 3;
    c.beginPath();
    const sign = d === 1 ? 1 : -1;
    c.moveTo(x + 30 - sign * 5, y + 19);
    c.lineTo(x + 30 + sign * 5, y + 26);
    c.lineTo(x + 30 - sign * 5, y + 33);
    c.stroke();
    c.restore();
  }
  if (game.arena === 'jungle') drawTempleFloor(c, game, time);
}

// Solid ground hazards are distinct from holes: ivy and electrical discharge.
export function themedHazard(c, x, y, theme, time, progress = 1) {
  if (theme === 'classic') return classicWarning(c, x, y, progress);
  if (theme === 'desert') return dunesWarning(c, x, y, time, progress);
  if (theme === 'jungle') return poisonSeep(c, x, y, progress);
  c.save();
  c.translate(x, y);
  c.globalAlpha = 0.25 + 0.75 * progress;
  if (theme === 'ice') {
    c.fillStyle = '#d9eaf0';
    c.fillRect(0, 0, 60, 60);
    c.fillStyle = '#eff8fa';
    c.fillRect(0, 0, 60, 60);
  } else {
    // The floor remains usable throughout the warning; show its imminent pull.
    c.strokeStyle = '#c1a6ff';
    c.lineWidth = 2;
    c.setLineDash([5, 5]);
    c.strokeRect(5, 5, 50, 50);
    c.setLineDash([]);
    const angle = Math.atan2(390 - (y + 30), 450 - (x + 30));
    c.translate(30, 30);
    c.rotate(angle);
    c.beginPath();
    c.moveTo(-10, -5);
    c.lineTo(0, 0);
    c.lineTo(-10, 5);
    c.stroke();
  }
  c.restore();
}

// Shared height and perspective; each material has its own readable construction.
export function themedBlock(c, x, y, theme, fragile, variant) {
  if (theme === 'volcano') return false;
  if (theme === 'classic') return classicBlock(c, x, y, fragile), true;
  if (theme === 'desert') return dunesBlock(c, x, y, fragile, variant), true;
  c.save();
  c.translate(x, y);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const rect = (rx, ry, w, h, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(rx, ry, w, h, r);
    c.fill();
  };
  const line = (points, color, width = 2) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    points.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.stroke();
  };
  const poly = (points, color) => {
    c.fillStyle = color;
    c.beginPath();
    points.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.closePath();
    c.fill();
  };
  rect(5, 12, 50, 44, 8, '#101e2566');
  if (theme === 'jungle') {
    if (fragile) {
      rect(7, -3, 46, 57, 6, '#58603a');
      rect(7, -6, 46, 42, 6, '#b3a866');
      for (let i = 0; i < 5; i++) {
        rect(10 + i * 8, -3, 7, 37, 3, i % 2 ? '#809750' : '#a6b768');
        line(
          [
            [11 + i * 8, 8],
            [15 + i * 8, 8],
          ],
          '#4d663b',
          1.5,
        );
        line(
          [
            [11 + i * 8, 22],
            [15 + i * 8, 22],
          ],
          '#4d663b',
          1.5,
        );
      }
      for (const row of [0, 29]) {
        line(
          [
            [9, row],
            [51, row],
          ],
          '#dbc18b',
          4,
        );
        line(
          [
            [9, row - 1],
            [51, row - 1],
          ],
          '#f0daaa',
          1,
        );
      }
      line(
        [
          [16, 32],
          [44, -1],
        ],
        '#7a673d',
        4,
      );
      line(
        [
          [11, 45],
          [48, 45],
        ],
        '#a6a06a',
        2,
      );
    } else {
      rect(5, 0, 50, 54, 9, '#34483d');
      poly(
        [
          [6, 2],
          [12, -6],
          [45, -5],
          [55, 4],
          [51, 37],
          [11, 38],
          [5, 29],
        ],
        '#6a7a5d',
      );
      poly(
        [
          [12, -3],
          [44, -2],
          [49, 5],
          [42, 15],
          [15, 14],
          [8, 7],
        ],
        '#8b9b6b',
      );
      line(
        [
          [14, 24],
          [24, 18],
          [36, 24],
          [43, 19],
        ],
        '#3d5441',
        3,
      );
      for (let i = 0; i < 4; i++)
        rect(9 + i * 10, -3 + (i % 2) * 2, 13, 7, 4, i % 2 ? '#4f8548' : '#75a257');
      line(
        [
          [45, 5],
          [41, 14],
          [46, 22],
          [42, 32],
        ],
        '#436c39',
        3,
      );
      poly(
        [
          [43, 13],
          [51, 9],
          [50, 18],
        ],
        '#90b16b',
      );
      line(
        [
          [13, 47],
          [46, 47],
        ],
        '#54694b',
      );
    }
  } else if (theme === 'ice') {
    if (fragile) {
      rect(7, -1, 46, 54, 7, '#9abccf');
      rect(7, -6, 46, 42, 8, '#edf6f7');
      rect(10, -4, 40, 11, 6, '#ffffff');
      poly(
        [
          [9, 24],
          [20, 28],
          [36, 26],
          [51, 23],
          [50, 34],
          [11, 35],
        ],
        '#d4e6ed',
      );
      line(
        [
          [12, 42],
          [21, 44],
          [36, 43],
          [47, 41],
        ],
        '#c8dee8',
        2,
      );
      rect(14, 9, 6, 3, 2, '#dcebf0');
      rect(39, 17, 5, 3, 2, '#d5e6ec');
    } else {
      rect(5, 0, 50, 54, 8, '#29475b');
      poly(
        [
          [6, 2],
          [13, -6],
          [44, -6],
          [55, 3],
          [51, 37],
          [10, 37],
          [5, 29],
        ],
        variant % 2 ? '#527688' : '#5a7e8f',
      );
      poly(
        [
          [13, -3],
          [42, -3],
          [49, 4],
          [45, 12],
          [13, 12],
          [8, 5],
        ],
        '#6c8d9d',
      );
      line(
        [
          [13, -2],
          [42, -2],
        ],
        '#a9c7d3',
        1.5,
      );
      line(
        [
          [12, 42],
          [46, 42],
        ],
        '#365565',
        2,
      );
      line(
        [
          [12, 48],
          [46, 48],
        ],
        '#3f6277',
        1.5,
      );
      line(
        [
          [15, 26],
          [25, 23],
        ],
        '#7d9fae',
        1.5,
      );
    }
  } else if (theme === 'lab') {
    if (fragile) {
      rect(6, 40, 48, 14, 5, '#4d657b');
      rect(9, 43, 42, 4, 2, '#9fb7c9');
      rect(9, -3, 42, 45, 10, '#8cb6c8');
      rect(12, -2, 36, 42, 9, '#c5eaf0');
      rect(15, 13, 30, 25, 7, variant % 2 ? '#a7baa0' : '#63bfb9');
      line(
        [
          [15, 14],
          [22, 12],
          [31, 15],
          [45, 13],
        ],
        '#d9fbf4',
        2,
      );
      rect(14, 0, 5, 31, 2, '#eefbff99');
      rect(38, 0, 3, 31, 2, '#eefbff66');
      rect(12, -6, 36, 9, 5, '#647f97');
      rect(17, -5, 26, 3, 2, '#bfd7e5');
      rect(22, 20, 16, 12, 3, '#eef5ef');
      poly(
        [
          [26, 29],
          [30, 22],
          [34, 29],
        ],
        '#6c78a0',
      );
      rect(25, 39, 10, 5, 2, '#445d77');
    } else {
      rect(5, -2, 50, 56, 7, '#253e4d');
      rect(5, -6, 50, 43, 7, '#92a5ad');
      rect(10, -1, 40, 32, 4, '#4c6473');
      rect(16, 5, 28, 20, 3, '#344d5b');
      for (const xx of [13, 47])
        for (const yy of [2, 28]) {
          rect(xx - 2, yy - 2, 4, 4, 1, '#c8d4d5');
        }
      for (let i = 0; i < 3; i++)
        line(
          [
            [21, 10 + i * 5],
            [39, 10 + i * 5],
          ],
          '#7894a0',
          2,
        );
      rect(9, 40, 42, 8, 2, '#192f3d');
      for (let i = 0; i < 4; i++)
        poly(
          [
            [11 + i * 10, 40],
            [16 + i * 10, 40],
            [20 + i * 10, 48],
            [15 + i * 10, 48],
          ],
          '#93c8d7',
        );
    }
  }
  c.restore();
  return true;
}

export function drawWind(c, game, time) {
  const [dx, dy, strength] = game.wind ?? [0, 0, 0];
  if (game.arena !== 'ice' || strength <= 0) return;
  c.save();
  c.strokeStyle = '#d2f5ff';
  c.lineWidth = 1.5;
  c.globalAlpha = 0.1 + Math.min(0.3, strength * 0.04);
  for (let i = 0; i < 40; i++) {
    const travel = time * (60 + strength * 24),
      x = (((i * 173 + dx * travel) % 900) + 900) % 900,
      y = (((i * 113 + dy * travel) % 780) + 780) % 780;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - dx * (12 + strength * 3), y - dy * (12 + strength * 3));
    c.stroke();
  }
  c.restore();
}

// Connected snow mask with rounded outer and inner corners, for the cells in
// `rows` (all rows by default), lifted by `lift` pixels.
function snowMask(c, game, rows = null, lift = 0) {
  const snow = (x, y) => game.tile(x, y) === 'hazard';
  const radius = 18;
  c.beginPath();
  for (let y = 0; y < 13; y++) {
    if (rows && !rows.includes(y)) continue;
    for (let x = 0; x < 15; x++) {
      const px = x * 60,
        py = y * 60 - lift,
        n = snow(x, y - 1),
        e = snow(x + 1, y),
        s = snow(x, y + 1),
        w = snow(x - 1, y);
      if (snow(x, y)) {
        const tl = !n && !w ? radius : 0,
          tr = !n && !e ? radius : 0,
          br = !s && !e ? radius : 0,
          bl = !s && !w ? radius : 0;
        c.moveTo(px + tl, py);
        c.lineTo(px + 60 - tr, py);
        c.quadraticCurveTo(px + 60, py, px + 60, py + tr);
        c.lineTo(px + 60, py + 60 - br);
        c.quadraticCurveTo(px + 60, py + 60, px + 60 - br, py + 60);
        c.lineTo(px + bl, py + 60);
        c.quadraticCurveTo(px, py + 60, px, py + 60 - bl);
        c.lineTo(px, py + tl);
        c.quadraticCurveTo(px, py, px + tl, py);
        c.closePath();
      } else {
        for (const [active, cx, cy, dx, dy] of [
          [n && w, px, py, 1, 1],
          [n && e, px + 60, py, -1, 1],
          [s && e, px + 60, py + 60, -1, -1],
          [s && w, px, py + 60, 1, -1],
        ])
          if (active) {
            c.moveTo(cx, cy);
            c.lineTo(cx + dx * radius, cy);
            c.quadraticCurveTo(cx, cy, cx, cy + dy * radius);
            c.closePath();
          }
      }
    }
  }
}

// The avalanche is a deep layer of snow: its lifted top hides what lies
// behind it, its south edges show a snow face, and objects in front of it
// still paint over it. `at(depth, paint)` schedules into the depth-sorted scene.
const SNOW_DEPTH = 22;
export function drawAvalanche(c, game, time, at) {
  if (game.arena !== 'ice' || game.time < 95) return;
  const [dx, dy] = game.wind;
  const inset = game.layout === 'small' ? 2 : 0;
  const left = inset * 60,
    right = (15 - inset) * 60,
    top = inset * 60,
    bottom = (13 - inset) * 60;
  const H = SNOW_DEPTH;
  // Before 1:40 a wall of snow rolls toward the arena edge.
  const distance = Math.max(0, 100 - game.time) * 16;
  const edge = (dx ? (dx > 0 ? left : right) : dy > 0 ? top : bottom) - (dx || dy) * distance;
  const wall = dx
    ? [dx > 0 ? edge - 85 : edge, top - 45, 85, bottom - top + 90]
    : [left - 45, dy > 0 ? edge - 85 : edge, right - left + 90, 85];
  at(wall[1] + wall[3], () => {
    c.save();
    c.fillStyle = '#c3dde8';
    c.fillRect(wall[0], wall[1], wall[2], wall[3]);
    c.fillStyle = '#edf8fc';
    c.fillRect(wall[0], wall[1] - H, wall[2], wall[3]);
    if (game.time < 100)
      for (let i = 0; i < 18; i++) {
        const wave = Math.sin(time * 4 + i * 0.8) * 5,
          along = (dx ? top : left) - 30 + (i * ((dx ? bottom - top : right - left) + 60)) / 17;
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.ellipse(
          dx ? edge : along,
          (dy ? edge : along) - H,
          11 + wave * 0.4,
          9 + wave * 0.3,
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
    c.restore();
  });
  if (game.time < 100) return;
  for (let y = 0; y < 13; y++) {
    if (!game.grid[y].includes('hazard')) continue;
    at(y * 60 + 60, () => {
      c.save();
      snowMask(c, game, [y]);
      c.fillStyle = '#bfdbe7';
      c.fill(); // South-facing snow face, revealed below the lifted top.
      snowMask(c, game, [y], H);
      c.fillStyle = '#eff8fa';
      c.fill();
      c.clip();
      c.strokeStyle = '#aacbd955';
      c.lineWidth = 4;
      for (let i = 0; i < 22; i++) {
        const shift = (time * 65 + i * 63) % 1000;
        const sx = dx ? (dx > 0 ? shift : 900 - shift) : i * 43,
          sy = (dy ? (dy > 0 ? shift : 780 - shift) : i * 37) - H;
        c.beginPath();
        c.moveTo(sx - dy * 55, sy - dx * 55);
        c.quadraticCurveTo(sx + dx * 15, sy + dy * 15, sx + dy * 55, sy + dx * 55);
        c.stroke();
      }
      for (let i = 0; i < 70; i++) {
        const sx = (((i * 173 + dx * time * 135) % 900) + 900) % 900,
          sy = ((((i * 113 + dy * time * 135) % 780) + 780) % 780) - H;
        c.fillStyle = i % 3 ? '#ffffffbb' : '#c4dce6';
        c.beginPath();
        c.ellipse(sx, sy, 3 + (i % 4), 2 + (i % 3), 0.3, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      // Rolling puffs along the advancing lip of this row.
      for (let x = 0; x < 15; x++) {
        const next = game.tile(x + dx, y + dy);
        if (
          game.tile(x, y) !== 'hazard' ||
          next === 'hazard' ||
          next === 'void' ||
          x + dx < 0 ||
          x + dx >= 15 ||
          y + dy < 0 ||
          y + dy >= 13
        )
          continue;
        for (let i = 0; i < 3; i++) {
          const along = (i + 0.5) * 20,
            phase = time * 5 + x * 0.7 + y * 0.9 + i;
          const px = x * 60 + (dx ? (dx > 0 ? 57 : 3) : along),
            py = y * 60 + (dy ? (dy > 0 ? 57 : 3) : along) - H;
          const puff = 7 + Math.sin(phase) * 2;
          c.fillStyle = '#aecddc';
          c.beginPath();
          c.ellipse(px - dx * 4, py - dy * 4 + 6, puff + 4, puff, 0, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = '#f9ffff';
          c.beginPath();
          c.ellipse(px - dx * 2, py - dy * 2, puff + 1, puff * 0.75, 0, 0, Math.PI * 2);
          c.fill();
        }
      }
    });
  }
}

export function drawIceberg(c, game) {
  if (game.arena !== 'ice') return;
  const inset = game.layout === 'small' ? 2 : 0,
    x = inset * 60,
    y = inset * 60;
  const right = (15 - inset) * 60,
    bottom = (13 - inset) * 60;
  const poly = (points, color) => {
    c.fillStyle = color;
    c.beginPath();
    points.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.closePath();
    c.fill();
  };
  c.save();
  c.fillStyle = '#061e3355';
  c.beginPath();
  c.ellipse((x + right) / 2, bottom + 31, (right - x) / 2 + 22, 22, 0, 0, Math.PI * 2);
  c.fill();
  // A deep front face and thin side faces share the blocks' viewing angle.
  poly(
    [
      [x - 4, bottom - 9],
      [right + 4, bottom - 9],
      [right - 8, bottom + 29],
      [right - 42, bottom + 47],
      [x + 36, bottom + 44],
      [x - 10, bottom + 20],
    ],
    '#609eb8',
  );
  poly(
    [
      [x - 4, bottom - 9],
      [right + 4, bottom - 9],
      [right - 4, bottom + 7],
      [x + 6, bottom + 8],
    ],
    '#bde7ee',
  );
  poly(
    [
      [right - 3, y + 8],
      [right + 14, y + 21],
      [right + 14, bottom + 19],
      [right - 8, bottom + 29],
      [right - 3, bottom - 10],
    ],
    '#518da9',
  );
  poly(
    [
      [x + 3, y + 8],
      [x - 10, y + 21],
      [x - 10, bottom + 20],
      [x + 4, bottom + 30],
      [x + 3, bottom - 10],
    ],
    '#90c5d5',
  );
  for (let i = 0; i < 8; i++) {
    const at = x + 27 + ((right - x - 54) * i) / 7;
    poly(
      [
        [at, bottom + 9],
        [at + 13, bottom + 7],
        [at + 8, bottom + 35],
        [at - 6, bottom + 34],
      ],
      i % 2 ? '#87bfd0' : '#3f819f',
    );
  }
  c.restore();
}

// Map cards: one small vector diorama per arena, sharing framing and lighting
// (light from the upper left, a soft ground shadow, one hazard accent each).
const ARENA_ICONS = {
  classic: `
    <defs><linearGradient id="ic-grass" x2="0" y2="1"><stop stop-color="#7cc864"/><stop offset="1" stop-color="#4f9a45"/></linearGradient></defs>
    <path d="M18 50q0-8 8-8h108q8 0 8 8v34H18Z" fill="url(#ic-grass)" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M18 84h124v8q0 6-6 6H24q-6 0-6-6Z" fill="#7a5233" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M30 88h100" stroke="#5aa44d" stroke-width="3" stroke-dasharray="4 5"/>
    <g stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"><rect x="30" y="34" width="24" height="24" rx="4" fill="#a1adb7"/><rect x="30" y="52" width="24" height="10" rx="3" fill="#4d5660"/>
    <rect x="106" y="34" width="24" height="24" rx="4" fill="#a1adb7"/><rect x="106" y="52" width="24" height="10" rx="3" fill="#4d5660"/>
    <rect x="68" y="26" width="24" height="24" rx="4" fill="#d06d42"/><rect x="68" y="44" width="24" height="10" rx="3" fill="#7a3d2a"/></g>
    <path d="M72 33h16M72 40h16M80 26v7M76 33v7M84 33v7" stroke="#f3c2a0" stroke-width="1.6"/>
    <path d="M34 38h16M110 38h16" stroke="#d6dee4" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="80" cy="74" r="13" fill="#2b3644" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><circle cx="75" cy="69" r="3.5" fill="#cfd9ea"/>
    <path d="M86 63q5-9 12-6" fill="none" stroke="#d8a868" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="99" cy="57" r="4" fill="#ffd36b"/><path d="M99 49v3M105 55h-3M104 51l-2 2" stroke="#ffe7a3" stroke-width="2" stroke-linecap="round"/>
    <path d="M40 74l3-5 3 5M118 72l3-5 3 5" fill="none" stroke="#b6ec8f" stroke-width="2" stroke-linecap="round"/>`,
  volcano: `
    <defs><linearGradient id="ic-rock" x2="1"><stop stop-color="#76838a"/><stop offset=".55" stop-color="#4d5960"/><stop offset="1" stop-color="#2f3a41"/></linearGradient>
    <radialGradient id="ic-glow" cy=".3"><stop stop-color="#ffd36b"/><stop offset="1" stop-color="#ff7a2f" stop-opacity="0"/></radialGradient></defs>
    <circle cx="58" cy="18" r="9" fill="#a4adb0aa"/><circle cx="72" cy="10" r="7" fill="#a4adb088"/><circle cx="98" cy="14" r="8" fill="#a4adb066"/>
    <ellipse cx="80" cy="30" rx="34" ry="16" fill="url(#ic-glow)"/>
    <path d="M12 96 52 32q4-5 10-5h36q6 0 10 5l40 64Z" fill="url(#ic-rock)" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="80" cy="30" rx="25" ry="6.5" fill="#3a2a25" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="80" cy="31" rx="18" ry="3.8" fill="#ffc35f"/>
    <path d="M70 34c-4 14 8 20 0 34s6 18 3 28M92 34c6 12-4 18 5 30s-2 20 4 32" fill="none" stroke="#c9472a" stroke-width="8" stroke-linecap="round"/>
    <path d="M70 34c-4 14 8 20 0 34s6 18 3 28M92 34c6 12-4 18 5 30s-2 20 4 32" fill="none" stroke="#ffb14f" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M28 82l10-6 6 8M118 70l9 6-3 8" fill="none" stroke="#97a4a6" stroke-width="3" stroke-linejoin="round"/>
    <path d="M44 56q6-10 14-14" stroke="#9aa7ad" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="64" cy="20" r="2.5" fill="#ffb35c"/><circle cx="100" cy="22" r="2" fill="#ff8c4c"/><circle cx="86" cy="6" r="2" fill="#ffcf73"/>`,
  jungle: `
    <defs><linearGradient id="ic-stone" x2="0" y2="1"><stop stop-color="#b3c08e"/><stop offset="1" stop-color="#6f8059"/></linearGradient></defs>
    <circle cx="22" cy="58" r="20" fill="#2f6a3e" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><circle cx="38" cy="44" r="15" fill="#4c8f4a" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><circle cx="33" cy="39" r="4" fill="#8ccf78"/>
    <circle cx="138" cy="56" r="21" fill="#2f6a3e" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><circle cx="123" cy="42" r="14" fill="#4c8f4a" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><circle cx="118" cy="37" r="4" fill="#8ccf78"/>
    <g stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round" fill="url(#ic-stone)"><path d="M26 92V78h108v14Z"/><path d="M38 78V65h84v13Z"/><path d="M50 65V52h60v13Z"/><path d="M62 52V40h36v12Z"/><path d="M58 40l7-12h30l7 12Z"/></g>
    <path d="M29 80h102M41 67h78M53 54h54" stroke="#e2e8c2" stroke-width="2"/>
    <path d="M70 92V76q10-11 20 0v16Z" fill="#14271f" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M73 34q7-6 14 0-7 6-14 0Z" fill="#7fe0d0" stroke="#1f2a33" stroke-width="1.5"/>
    <path d="M44 66q-5 10 2 18M116 66q5 10-2 18M60 53q-4 8 2 13M100 53q4 8-2 13" fill="none" stroke="#3f7a3a" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="46" cy="84" r="2.5" fill="#f58fa4"/><circle cx="114" cy="84" r="2.5" fill="#ffd46d"/>
    <path d="M8 96q12-6 24 0t24 0 24 0 24 0 24 0 24 0v6H8Z" fill="#4e8a3e" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>`,
  ice: `
    <defs><linearGradient id="ic-ice" x2="1" y2="1"><stop stop-color="#f4fdff"/><stop offset="1" stop-color="#8fcbe2"/></linearGradient>
    <linearGradient id="ic-sea" x2="0" y2="1"><stop stop-color="#4f9ec4"/><stop offset="1" stop-color="#2c6f96"/></linearGradient></defs>
    <path d="M6 88q18-6 36 0t36 0 36 0 36 0v14H6Z" fill="url(#ic-sea)" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M20 86 34 56l16-6 20-28 18 18 14-14 22 30 12 30Z" fill="url(#ic-ice)" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M34 56l16-6 20-28 18 18 14-14 22 30-8 4-12-14-12 10-16-18-14 20-14 4Z" fill="#ffffff"/>
    <path d="M50 50l8 16M88 40l-6 22M102 26l4 20M70 22l-2 26" stroke="#9dd0e2" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M24 86h112" stroke="#d7f0f6" stroke-width="3" stroke-linecap="round"/>
    <path d="M118 22q14-4 26 4-10-1-18 5M124 34q12-2 20 3" fill="none" stroke="#e8f8ff" stroke-width="3" stroke-linecap="round"/>
    <circle cx="140" cy="16" r="3" fill="#fff"/><circle cx="20" cy="30" r="2.5" fill="#fff"/><circle cx="30" cy="20" r="2" fill="#fff"/>`,
  lab: `
    <defs><linearGradient id="ic-metal" x2="0" y2="1"><stop stop-color="#a9c0cf"/><stop offset="1" stop-color="#5c7790"/></linearGradient>
    <radialGradient id="ic-hole"><stop offset=".45" stop-color="#05070c"/><stop offset=".75" stop-color="#6a4fd0"/><stop offset="1" stop-color="#6a4fd0" stop-opacity="0"/></radialGradient></defs>
    <path d="M14 80q0-8 8-8h116q8 0 8 8v10q0 6-6 6H20q-6 0-6-6Z" fill="url(#ic-metal)" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M24 86h112" stroke="#2d4357" stroke-width="5" stroke-linecap="round"/>
    <circle cx="34" cy="86" r="2.5" fill="#7ff0c8"/><circle cx="126" cy="86" r="2.5" fill="#ff7a8a"/><circle cx="80" cy="86" r="2.5" fill="#ffd46d"/>
    <path d="M44 74V48q0-30 36-30t36 30v26Z" fill="#c6eef544" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="80" cy="50" r="20" fill="url(#ic-hole)"/>
    <circle cx="80" cy="50" r="10" fill="#05070c" stroke="#b8a6ff" stroke-width="1.5"/>
    <ellipse cx="80" cy="50" rx="26" ry="7" fill="none" stroke="#9fe8ee" stroke-width="2.5" transform="rotate(-12 80 50)"/>
    <path d="M54 34q8-12 22-14" stroke="#ffffffcc" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M22 72V44h14v28M124 72V44h14v28" fill="#3e5672" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M26 50h6M26 56h6M128 50h6M128 56h6" stroke="#7ff0c8" stroke-width="2.5" stroke-linecap="round"/>`,
  desert: `
    <defs><linearGradient id="ic-sand" x2="0" y2="1"><stop stop-color="#f0cf92"/><stop offset="1" stop-color="#c99556"/></linearGradient>
    <linearGradient id="ic-worm" x2="1"><stop stop-color="#e2ab74"/><stop offset="1" stop-color="#9a6238"/></linearGradient></defs>
    <circle cx="128" cy="22" r="11" fill="#ffe39a" stroke="#f3b65a" stroke-width="2.5"/>
    <path d="M6 70q30-18 62-6t86-8v42H6Z" fill="url(#ic-sand)" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M14 82q14-5 28 0M96 78q14-5 28 0M60 92q12-4 24 0" fill="none" stroke="#f6e0b3" stroke-width="2.5" stroke-linecap="round"/>
    <ellipse cx="62" cy="78" rx="16" ry="5" fill="#7a532d"/>
    <path d="M58 80q-4-30 14-42t30 2" fill="none" stroke="#1f2a33" stroke-width="22" stroke-linecap="round"/>
    <path d="M58 80q-4-30 14-42t30 2" fill="none" stroke="url(#ic-worm)" stroke-width="17" stroke-linecap="round"/>
    <path d="M52 66h12M54 54l11 4M64 42l7 9M78 36l1 11" stroke="#8e5c33" stroke-width="2" stroke-linecap="round"/>
    <circle cx="101" cy="42" r="12" fill="#e0a874" stroke="#1f2a33" stroke-width="2.5"/>
    <circle cx="103" cy="43" r="8" fill="#4f1714"/>
    <path d="M96 43l2-3 2 3 2-3 2 3 2-3 2 3 2-3" fill="none" stroke="#f7ead0" stroke-width="1.6"/>
    <path d="M97 48l2 2 2-2 2 2 2-2 2 2 2-2" fill="none" stroke="#f7ead0" stroke-width="1.4"/>
    <circle cx="52" cy="66" r="3" fill="#e8c78d"/><circle cx="100" cy="64" r="2.5" fill="#e8c78d"/><circle cx="96" cy="56" r="2" fill="#e8c78d"/>
    <path d="M18 74v-16q0-4 4-4h14q4 0 4 4v16Z" fill="#bd8a50" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><path d="M18 62h22" stroke="#9a6a3a" stroke-width="2"/>
    <path d="M122 76q-8-2-8-12 0-8 10-9 10 1 10 9 0 10-8 12Z" fill="#c8763f" stroke="#1f2a33" stroke-width="2.5" stroke-linejoin="round"/><path d="M115 64h18" stroke="#2f7d8e" stroke-width="3"/>`,
};
export function arenaIcon(theme) {
  return `<svg viewBox="0 0 160 110" aria-hidden="true"><ellipse cx="80" cy="102" rx="70" ry="6" fill="#0a141c55"/>${ARENA_ICONS[theme]}</svg>`;
}
// The Wildgrove temple, seen like everything else from the south and above:
// four stepped tiers, each with a lit top face and a shaded south face, a
// central stair, side passages and a shrine on top. Covers the 5x3 footprint
// and anyone inside it.
export function sacredTree(c, x, y) {
  c.save();
  c.translate(x, y);
  const face = (px, py, w, h, color, r = 3) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(px, py, w, h, r);
    c.fill();
  };
  c.fillStyle = '#0a1a1166';
  c.beginPath();
  c.roundRect(-154, -86, 308, 184, 14);
  c.fill();
  const tops = ['#93a378', '#a0ae84', '#aebb90', '#bcc69d'],
    fronts = ['#55684a', '#5f7252', '#6a7d5b', '#768863'];
  for (let k = 0; k < 4; k++) {
    const w = 148 - 28 * k,
      north = -94 - 3 * k,
      south = 70 - 33 * k;
    face(-w, south - 2, 2 * w, 20, fronts[k]);
    face(-w, north, 2 * w, south - north + 2, tops[k], 5);
    c.fillStyle = '#e4ebc855';
    c.fillRect(-w + 6, north + 2, 2 * w - 12, 2);
    // Carved band on each riser.
    c.strokeStyle = '#3f5139';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let bx = -w + 14; bx < w - 8; bx += 22) {
      c.moveTo(bx, south + 6);
      c.lineTo(bx + 8, south + 6);
      c.lineTo(bx + 8, south + 12);
    }
    c.stroke();
  }
  // Side passages at the temple's east and west doors.
  for (const side of [-1, 1]) {
    face(side < 0 ? -150 : 128, -22, 22, 40, '#16271f', 4);
    face(side < 0 ? -150 : 128, -22, 22, 6, '#2b3e30', 2);
  }
  // Central stair up the south face, and the south doorway beneath it.
  for (let step = 0; step < 9; step++) {
    const sy = 72 - step * 11,
      sw = 22 - step * 0.6;
    face(-sw, sy, 2 * sw, 7, step % 2 ? '#b9c49a' : '#c7d0a8', 2);
    face(-sw, sy + 7, 2 * sw, 4, '#5d704e', 1);
  }
  face(-18, 64, 36, 26, '#12231b', 9);
  // The shrine on the top tier.
  face(-40, -76, 80, 34, '#6a7d5b', 4);
  face(-46, -98, 92, 26, '#b2be92', 6);
  face(-46, -76, 92, 6, '#5c6f4f', 2);
  face(-12, -66, 24, 24, '#132219', 8);
  c.fillStyle = '#7fe0d0';
  c.beginPath();
  c.ellipse(0, -88, 10, 4.5, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#132219';
  c.beginPath();
  c.arc(0, -88, 2.4, 0, Math.PI * 2);
  c.fill();
  // Moss and hanging vines.
  c.fillStyle = '#5f8f4a';
  for (const [mx, my, r] of [
    [-120, -60, 14],
    [104, -40, 12],
    [-70, 20, 10],
    [80, 30, 9],
    [-30, -50, 8],
  ]) {
    c.beginPath();
    c.ellipse(mx, my, r, r * 0.55, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = '#3f7a3a';
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.beginPath();
  for (const [vx, top, len] of [
    [-128, 68, 18],
    [-96, 36, 30],
    [100, 68, 16],
    [70, 4, 34],
    [-58, 4, 22],
  ]) {
    c.moveTo(vx, top);
    c.quadraticCurveTo(vx + 6, top + len / 2, vx - 2, top + len);
  }
  c.stroke();
  c.fillStyle = '#6fae55';
  for (const [lx, ly] of [
    [-128, 86],
    [-96, 66],
    [100, 84],
    [70, 38],
    [-58, 26],
  ]) {
    c.beginPath();
    c.ellipse(lx, ly, 5, 3, 0.6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
// Frost grows during the last two seconds before the shell forms.
export function freezingFrost(c, x, y, stillFor, time) {
  const progress = Math.max(0, Math.min(1, (stillFor - 3) / 2));
  if (!progress) return;
  c.save();
  c.translate(x, y);
  c.strokeStyle = '#d9f8ff';
  c.lineWidth = 2;
  c.globalAlpha = 0.3 + 0.5 * progress;
  c.beginPath();
  c.ellipse(0, 17, 20, 7, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  c.stroke();
  for (let i = 0; i < 8; i++) {
    if (progress < (i + 1) / 10) continue;
    const a = (i * Math.PI) / 4,
      px = Math.cos(a) * 19,
      py = Math.sin(a) * 18 - 2;
    c.globalAlpha = (0.3 + 0.5 * progress) * (0.85 + 0.15 * Math.sin(time * 3 + i));
    c.beginPath();
    c.moveTo(px - 3, py);
    c.lineTo(px + 3, py);
    c.moveTo(px, py - 3);
    c.lineTo(px, py + 3);
    c.moveTo(px - 2, py - 2);
    c.lineTo(px + 2, py + 2);
    c.stroke();
  }
  c.restore();
}
export function iceShell(c, x, y, progress) {
  c.save();
  c.translate(x, y);
  c.fillStyle = '#8acee47a';
  c.strokeStyle = '#d1f6fc';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-21, 16);
  c.lineTo(-22, -16);
  c.lineTo(-12, -26);
  c.lineTo(15, -25);
  c.lineTo(22, -15);
  c.lineTo(21, 18);
  c.closePath();
  c.fill();
  c.stroke();
  c.strokeStyle = '#edfaff';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(-17, -15);
  c.lineTo(-13, -20);
  c.lineTo(4, -20);
  c.stroke();
  if (progress > 0) {
    c.strokeStyle = '#347ba1';
    c.globalAlpha = Math.min(1, progress * 3);
    c.beginPath();
    c.moveTo(2, -22);
    c.lineTo(2 - 5 * Math.min(1, progress * 3), -22 + 13 * Math.min(1, progress * 3));
    if (progress > 0.33) {
      const f = Math.min(1, (progress - 0.33) * 3);
      c.lineTo(-3 + 10 * f, -9 + 9 * f);
    }
    if (progress > 0.66) {
      const f = (progress - 0.66) / 0.34;
      c.lineTo(7 - 10 * f, 17 * f);
    }
    c.stroke();
  }
  c.restore();
}

export function labCore(c, game, time) {
  const active = game.time >= 100,
    phase = Math.max(0, Math.min(1, (game.time - 100) / 60));
  c.save();
  c.translate(450, 390);
  const unstable = !active && game.time >= 90;
  if (unstable) c.translate(Math.sin(time * 19) * 0.7, Math.cos(time * 23) * 0.5);
  if (!active) {
    // Three-by-three containment plinth with a transparent, domed enclosure.
    c.fillStyle = '#25394b';
    c.beginPath();
    c.roundRect(-86, -62, 172, 147, 12);
    c.fill();
    c.fillStyle = '#7792a5';
    c.beginPath();
    c.roundRect(-84, -70, 168, 137, 12);
    c.fill();
    c.strokeStyle = '#a8cbd5';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-77, -65, 154, 122, 9);
    c.stroke();
    const deck = dy => {
      c.beginPath();
      c.moveTo(-62, dy - 12);
      c.lineTo(49, dy - 12);
      c.quadraticCurveTo(56, dy - 12, 63, dy);
      c.lineTo(63, dy + 29);
      c.quadraticCurveTo(63, dy + 35, 55, dy + 35);
      c.lineTo(-49, dy + 35);
      c.quadraticCurveTo(-57, dy + 35, -62, dy + 24);
      c.closePath();
    };
    deck(18);
    c.fillStyle = '#334d69';
    c.fill();
    deck(10);
    c.fillStyle = '#a7c7d4';
    c.fill();
    deck(4);
    c.fillStyle = '#34425e';
    c.fill();
    // A single horizontal orbit keeps a steady perspective and depth ordering.
    const pulse = 1 + Math.sin(time * (unstable ? 8 : 1.8)) * (unstable ? 0.045 : 0.015);
    const orbitAngle = time * (unstable ? 3.2 : 0.6),
      rx = 40,
      ry = 26;
    const orbitHalf = front => {
      c.strokeStyle = unstable ? '#e8b877' : front ? '#a5ede9' : '#91c9d0';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(0, -8, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      c.stroke();
      if (Math.sin(orbitAngle) >= 0 === front) {
        c.fillStyle = unstable ? '#ffbd70' : '#d1ffff';
        c.beginPath();
        c.arc(Math.cos(orbitAngle) * rx, -8 + Math.sin(orbitAngle) * ry, 2.5, 0, Math.PI * 2);
        c.fill();
      }
    };
    orbitHalf(false);
    const sphere = c.createRadialGradient(-8, -17, 2, 0, -8, 25 * pulse);
    sphere.addColorStop(0, '#a4d2d9');
    sphere.addColorStop(0.65, '#70a7b6');
    sphere.addColorStop(1, '#3e687d');
    c.fillStyle = sphere;
    c.beginPath();
    c.arc(0, -8, 25 * pulse, 0, Math.PI * 2);
    c.fill();
    orbitHalf(true);
    const glass = () => {
      c.beginPath();
      c.moveTo(-70, 24);
      c.lineTo(-70, -49);
      c.quadraticCurveTo(-70, -56, -63, -59);
      c.lineTo(52, -59);
      c.quadraticCurveTo(62, -59, 70, -47);
      c.lineTo(70, 30);
      c.quadraticCurveTo(70, 36, 62, 39);
      c.lineTo(-55, 39);
      c.quadraticCurveTo(-64, 39, -70, 24);
      c.closePath();
    };
    glass();
    c.fillStyle = '#b2e4ed33';
    c.fill();
    c.strokeStyle = '#b9e7ec99';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#e5ffff18';
    c.beginPath();
    c.moveTo(-63, -59);
    c.lineTo(52, -59);
    c.lineTo(66, -45);
    c.lineTo(-55, -45);
    c.closePath();
    c.fill();
    c.strokeStyle = '#f3ffff66';
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-55, 17);
    c.lineTo(-55, -42);
    c.lineTo(60, -42);
    c.stroke();
    c.strokeStyle = '#edfaff44';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(62, 29);
    c.lineTo(62, -40);
    c.stroke();
    c.fillStyle = '#405b75';
    c.beginPath();
    c.roundRect(-40, 59, 80, 16, 5);
    c.fill();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = unstable
        ? ['#ff554e', '#ffce69', '#72e5e3', '#a82332'][Math.floor(time * 8 + i * 1.7) % 4]
        : '#a9e5e4';
      c.fillRect(-29 + i * 13, 64, 7, 4);
    }
    if (unstable) {
      for (const x of [-78, 78]) {
        c.fillStyle = Math.floor(time * 7) % 2 ? '#ff5749' : '#752b32';
        c.beginPath();
        c.arc(x, -49, 4, 0, Math.PI * 2);
        c.fill();
      }
    }
  } else {
    const opening = game.time - 100;
    if (opening < 1.3) {
      c.save();
      c.globalAlpha = 1 - opening / 1.3;
      c.fillStyle = '#c6f1f1aa';
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4,
          r = 55 + opening * 32,
          px = Math.cos(a) * r,
          py = Math.sin(a) * r * 0.65 - opening * 20;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + 5, py - 12);
        c.lineTo(px + 11, py + 3);
        c.closePath();
        c.fill();
      }
      c.restore();
    }
    const radius = 20 + phase * 24;
    const glow = c.createRadialGradient(0, 0, radius * 0.65, 0, 0, radius * 1.8);
    glow.addColorStop(0, '#709bad77');
    glow.addColorStop(1, '#709bad00');
    c.fillStyle = glow;
    c.beginPath();
    c.ellipse(0, 0, radius * 1.8, radius * 1.3, 0, 0, Math.PI * 2);
    c.fill();
    const rings = Array.from({ length: 3 }, (_, i) => ({
      rx: radius + 8 + i * 4,
      ry: (radius + 9) * (0.35 + 0.12 * Math.sin(time * 0.3 + i)),
      angle: time * 0.18 + (i * Math.PI) / 3,
    }));
    const ringHalf = (ring, front, i) => {
      c.strokeStyle = front
        ? i === 1
          ? '#c8e6f1'
          : '#a9c6c9'
        : i === 1
          ? '#91b9cc77'
          : '#7b9da577';
      c.lineWidth = front ? 2.6 - i * 0.3 : 1.8;
      c.beginPath();
      c.ellipse(
        0,
        0,
        ring.rx,
        ring.ry,
        ring.angle,
        front ? 0 : Math.PI,
        front ? Math.PI : Math.PI * 2,
      );
      c.stroke();
    };
    rings.forEach((ring, i) => ringHalf(ring, false, i));
    c.fillStyle = '#060914';
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#b3d4d988';
    c.lineWidth = 1.5;
    c.stroke();
    rings.forEach((ring, i) => ringHalf(ring, true, i));
  }
  c.restore();
}
export function orbitTile(c, cell, age, material, game) {
  const t = Math.max(0, Math.min(1, age / 2.2)),
    cx = 450,
    cy = 390;
  const x = (cell % 15) * 60 + 30,
    y = Math.floor(cell / 15) * 60 + 30;
  const initial = Math.atan2(y - cy, x - cx),
    distance = Math.hypot(x - cx, y - cy);
  const angle = initial + t * (2.1 + t),
    r = distance * (1 - t) ** 1.3;
  c.save();
  c.translate(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  c.rotate(t * 3 + Math.sin(cell) * 0.05);
  const scale = (1 - t) * 0.9 + 0.1;
  c.scale(scale, scale);
  c.globalAlpha = 1 - t * t;
  floorTile(c, -30, -30, cell, 'lab');
  if (material === 'solid' || material === 'fragile')
    themedBlock(c, -30, -30, 'lab', material === 'fragile', cell);
  c.restore();
}
export function electricTrail(c, x, y, age, links, time) {
  const alpha = Math.max(0, 1 - age / TRAIL_SECONDS);
  c.save();
  c.translate(x + 30, y + 30);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const draw = () => {
    c.beginPath();
    for (let d = 0; d < 4; d++)
      if (links & (1 << d)) {
        const dx = [0, 1, 0, -1][d],
          dy = [-1, 0, 1, 0][d];
        c.moveTo(0, 0);
        for (let i = 1; i < 5; i++) {
          const wobble = i === 4 ? 0 : Math.sin(i * 2.6 + x * 0.03 + y * 0.02) * 3;
          c.lineTo(dx * i * 7.5 - dy * wobble, dy * i * 7.5 + dx * wobble);
        }
      }
    c.stroke();
  };
  if (!links) {
    c.strokeStyle = '#9cbded';
    c.lineWidth = 2;
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(0, 0, 5, 0, Math.PI * 2);
    c.stroke();
  } else {
    c.globalAlpha = alpha * 0.28;
    c.strokeStyle = '#7e97ee';
    c.lineWidth = 8;
    draw();
    c.globalAlpha = alpha * 0.85;
    c.strokeStyle = '#b7edf4';
    c.lineWidth = 2;
    draw();
  }
  if (age < 1.2) {
    c.globalAlpha = alpha * 0.6;
    c.fillStyle = '#dbf7ff';
    const at = (time * 2 + x * 0.01) % 1;
    c.beginPath();
    c.arc(Math.sin(x + y) * 12 * at, Math.cos(x - y) * 12 * at, 1.5, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

export function shakingLabTile(c, cell, progress, time, game, still = false) {
  const x = (cell % 15) * 60,
    y = Math.floor(cell / 15) * 60,
    material = game.tile(cell % 15, Math.floor(cell / 15));
  if (
    material === 'void' ||
    (Math.abs((cell % 15) - 7) <= 1 && Math.abs(Math.floor(cell / 15) - 6) <= 1)
  )
    return;
  c.save();
  c.translate(
    x + (still ? 0 : Math.sin(time * 31 + cell) * progress * 1.8),
    y - (still ? 0 : Math.sin(time * 24 + cell) ** 2 * progress * 2),
  );
  floorTile(c, 0, 0, cell, 'lab');
  const belt = game.conveyors?.find(([n]) => n === cell);
  if (belt) {
    c.save();
    c.translate(-x, -y);
    drawMechanisms(c, { conveyors: [belt] }, time);
    c.restore();
  }
  if (material === 'solid' || material === 'fragile')
    themedBlock(c, 0, 0, 'lab', material === 'fragile', cell);
  c.restore();
}
export function chemicalBomb(c, x, y, color, remaining, fuse, age, time) {
  c.save();
  c.translate(x, y);
  const pop = Math.min(1, age / 0.18),
    pulse = 1 + Math.sin(time * (remaining < 1 ? 20 : 5)) * 0.025;
  c.scale((0.65 + 0.35 * pop) * pulse, (0.65 + 0.35 * pop) * pulse);
  c.fillStyle = '#0b142866';
  c.beginPath();
  c.ellipse(0, 16, 17, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#adcbdc';
  c.strokeStyle = '#3b5674';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-5, -22);
  c.lineTo(-5, -11);
  c.lineTo(-15, 7);
  c.quadraticCurveTo(-19, 16, -9, 17);
  c.lineTo(9, 17);
  c.quadraticCurveTo(19, 16, 15, 7);
  c.lineTo(5, -11);
  c.lineTo(5, -22);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(-11, 1);
  c.quadraticCurveTo(-4, Math.sin(time * 5) * 2, 11, 1);
  c.lineTo(14, 9);
  c.quadraticCurveTo(16, 14, 8, 14);
  c.lineTo(-8, 14);
  c.quadraticCurveTo(-16, 14, -14, 9);
  c.closePath();
  c.fill();
  c.fillStyle = '#ecf6ff88';
  c.beginPath();
  c.roundRect(-10, -4, 3, 12, 2);
  c.fill();
  c.fillStyle = '#405678';
  c.beginPath();
  c.roundRect(-7, -25, 14, 6, 2);
  c.fill();
  for (let i = 0; i < 3; i++) {
    const t = (time * 1.3 + i * 0.31) % 1;
    c.globalAlpha = (1 - t) * 0.6;
    c.fillStyle = '#e2dbff';
    c.beginPath();
    c.arc((i - 1) * 5, 10 - t * 10, 1.4, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 20, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * remaining) / fuse);
  c.stroke();
  c.fillStyle = '#fff6e7';
  c.font = 'bold 11px system-ui';
  c.textAlign = 'center';
  c.fillText(remaining.toFixed(1), 0, 8);
  c.restore();
}

export function portalBlock(c, cell, time, front = false) {
  const x = (cell % 15) * 60,
    y = Math.floor(cell / 15) * 60,
    left = cell % 15 < 7;
  c.save();
  c.translate(x, y);
  c.lineJoin = 'round';
  const inner = left ? 42 : 18;
  if (!front) {
    // The inset floor belt enters the full opening without a height step.
    c.fillStyle = '#1a293e';
    c.fillRect(left ? inner : 0, 7, left ? 60 - inner : inner, 39);
    c.strokeStyle = '#8db6c5';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(left ? inner : 0, 7);
    c.lineTo(left ? 60 : inner, 7);
    c.moveTo(left ? inner : 0, 46);
    c.lineTo(left ? 60 : inner, 46);
    c.stroke();
  }
  if (front) {
    c.fillStyle = '#263f50';
    c.beginPath();
    c.roundRect(left ? 38 : 0, 46, left ? 22 : 22, 10, 3);
    c.fill();
    c.fillStyle = '#8ba7b4';
    c.beginPath();
    c.roundRect(left ? 38 : 0, 43, 22, 5, 2);
    c.fill();
    c.beginPath();
    c.rect(left ? 0 : 18, -12, left ? 42 : 42, 70);
    c.clip();
  }
  c.fillStyle = '#263f50';
  c.beginPath();
  c.roundRect(left ? 4 : 13, -7, 43, 62, 7);
  c.fill();
  c.fillStyle = '#91a9b5';
  c.beginPath();
  c.roundRect(left ? 4 : 13, -9, 43, 43, 7);
  c.fill();
  c.fillStyle = '#344a65';
  c.beginPath();
  c.roundRect(inner - 10, -4, 20, 51, 5);
  c.fill();
  c.fillStyle = '#111f30';
  c.beginPath();
  c.roundRect(inner - 8, 7, 16, 39, 4);
  c.fill();
  c.strokeStyle = '#99dde9';
  c.lineWidth = 2;
  c.stroke();
  c.strokeStyle = '#c1eeee';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(inner, 7);
  c.lineTo(inner, 46);
  c.stroke();
  c.fillStyle = '#526c82';
  c.beginPath();
  c.roundRect(left ? 8 : 29, 2, 15, 22, 3);
  c.fill();
  for (let i = 0; i < 3; i++) {
    c.fillStyle = '#bddbdc';
    c.fillRect(left ? 11 : 32, 6 + i * 6, 9, 2);
  }
  c.fillStyle = '#6c859b';
  c.fillRect(left ? 7 : 28, 43, 25, 10);
  c.fillStyle = '#bcdfed';
  c.fillRect(left ? 11 : 32, 48, 17, 2);
  c.restore();
}
export function chemicalSmoke(c, x, y, cell, time, age) {
  const grow = Math.min(1, age / 0.16);
  c.save();
  c.translate(x + 30, y + 25);
  // Broad overlapping lobes merge across adjacent blast cells, without canvas blur.
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + cell * 0.7,
      r = i === 0 ? 0 : 16;
    const px = Math.cos(a) * r + Math.sin(time * 1.4 + i) * 2,
      py = Math.sin(a) * r * 0.7 - 4;
    c.globalAlpha = grow * (i % 2 ? 0.82 : 0.74);
    c.fillStyle = ['#687a91', '#8b9eb2', '#a1b6c5'][i % 3];
    c.beginPath();
    c.ellipse(px, py, (16 + (i % 3) * 2) * grow, (15 + (i % 2) * 3) * grow, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = grow * 0.55;
  c.strokeStyle = '#d4ecf6';
  c.lineWidth = 1.7;
  const sway = Math.sin(time * 5 + cell) * 3;
  c.beginPath();
  c.moveTo(-19, -5);
  c.lineTo(-8, -7 + sway);
  c.lineTo(-3, 2);
  c.lineTo(5, -9);
  c.lineTo(18, -4 - sway);
  c.stroke();
  if (cell % 3 === 0) {
    c.strokeStyle = '#9edadd';
    c.beginPath();
    c.moveTo(4, 12);
    c.lineTo(9, 4);
    c.lineTo(15, 7);
    c.lineTo(21, 0);
    c.stroke();
  }
  c.restore();
}
