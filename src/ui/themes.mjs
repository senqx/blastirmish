import { floorTile } from './visuals.mjs';
// Shared geometry and theme accents; gameplay mechanisms come from C++ snapshots.
export function arenaSurface(c, w, h, time, theme) {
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
  for (const cell of game.plates ?? []) {
    const x = (cell % 15) * 60 + 30,
      y = Math.floor(cell / 15) * 60 + 27;
    if (game.tile(cell % 15, Math.floor(cell / 15)) === 'void') continue;
    c.fillStyle = '#86c783';
    c.beginPath();
    c.ellipse(x, y, 15, 10, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#28533f';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 8, y + 3);
    c.quadraticCurveTo(x, y - 7, x + 8, y + 1);
    c.stroke();
  }
  for (const [cell, at, opening] of game.gateWarnings ?? []) {
    const x = (cell % 15) * 60,
      y = Math.floor(cell / 15) * 60;
    c.strokeStyle = opening ? '#b8ed99' : '#ffd38d';
    c.globalAlpha = 0.45 + 0.35 * Math.sin(time * 9) ** 2;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(x + 3, y + 3, 54, 54, 7);
    c.stroke();
    c.globalAlpha = 1;
  }
  // Open gates retain a threshold marker; closed gates are rendered over blocks.
  for (const cell of game.gates ?? []) {
    if (game.tile(cell % 15, Math.floor(cell / 15)) !== 'floor') continue;
    const x = (cell % 15) * 60,
      y = Math.floor(cell / 15) * 60;
    c.strokeStyle = '#8bc488';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x + 6, y + 18);
    c.lineTo(x + 6, y + 42);
    c.moveTo(x + 54, y + 18);
    c.lineTo(x + 54, y + 42);
    c.stroke();
  }
}

// Solid ground hazards are distinct from holes: ivy and electrical discharge.
export function themedHazard(c, x, y, theme, time, progress = 1) {
  c.save();
  c.translate(x, y);
  c.globalAlpha = 0.25 + 0.75 * progress;
  if (theme === 'ice') {
    c.fillStyle = '#d9eaf0';
    c.fillRect(0, 0, 60, 60);
    c.fillStyle = '#eff8fa';
    c.fillRect(0, 0, 60, 60);
  } else if (theme === 'jungle') {
    c.fillStyle = '#52694155';
    c.fillRect(1, 1, 58, 58);
    for (let i = 0; i < 5; i++) {
      const px = 8 + i * 10 + Math.sin(time * 4 + i + x) * 4,
        py = 12 + ((i * 17) % 37) + Math.cos(time * 5 + i + y) * 4;
      c.fillStyle = '#def0bd99';
      c.beginPath();
      c.ellipse(px - 3, py - 3, 4, 2, Math.sin(time * 30), 0, Math.PI * 2);
      c.ellipse(px + 3, py - 3, 4, 2, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e9bd49';
      c.beginPath();
      c.ellipse(px, py, 5, 3, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#3a3a25';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(px, py - 2);
      c.lineTo(px, py + 2);
      c.stroke();
    }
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
  c.save();
  c.translate(x, y);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const rect = (x, y, w, h, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const line = (points, color, width = 2) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  const poly = (points, color) => {
    c.fillStyle = color;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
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
      for (const y of [0, 29]) {
        line(
          [
            [9, y],
            [51, y],
          ],
          '#dbc18b',
          4,
        );
        line(
          [
            [9, y - 1],
            [51, y - 1],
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

// Connected snow mask with rounded outer and inner corners.
function snowMask(c, game) {
  const snow = (x, y) => game.tile(x, y) === 'hazard';
  const radius = 18;
  c.beginPath();
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < 15; x++) {
      const px = x * 60,
        py = y * 60,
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

// Snow rolls over the covered area; the moving lip stays close to actual danger.
export function drawAvalanche(c, game, time) {
  if (game.arena !== 'ice' || game.time < 95) return;
  const [dx, dy] = game.wind;
  const inset = game.layout === 'small' ? 2 : 0;
  const left = inset * 60,
    right = (15 - inset) * 60,
    top = inset * 60,
    bottom = (13 - inset) * 60;
  const distance = Math.max(0, 100 - game.time) * 16;
  c.save();
  c.fillStyle = '#edf8fc';
  c.beginPath();
  if (dx) {
    const edge = (dx > 0 ? left : right) - dx * distance;
    c.rect(dx > 0 ? edge - 85 : edge, top - 45, 85, bottom - top + 90);
  } else {
    const edge = (dy > 0 ? top : bottom) - dy * distance;
    c.rect(left - 45, dy > 0 ? edge - 85 : edge, right - left + 90, 85);
  }
  c.fill();
  const approachEdge =
    (dx ? (dx > 0 ? left : right) : dy > 0 ? top : bottom) - (dx || dy) * distance;
  if (game.time < 100)
    for (let i = 0; i < 18; i++) {
      const wave = Math.sin(time * 4 + i * 0.8) * 5,
        along = (dx ? top : left) - 30 + (i * ((dx ? bottom - top : right - left) + 60)) / 17;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(
        dx ? approachEdge : along,
        dy ? approachEdge : along,
        11 + wave * 0.4,
        9 + wave * 0.3,
        0,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  c.restore();
  if (game.time < 100) return;
  const cells = [],
    edges = [];
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < 15; x++)
      if (game.tile(x, y) === 'hazard') {
        cells.push([x, y]);
        const next = game.tile(x + dx, y + dy);
        if (
          next !== 'hazard' &&
          next !== 'void' &&
          x + dx >= 0 &&
          x + dx < 15 &&
          y + dy >= 0 &&
          y + dy < 13
        )
          edges.push([x, y]);
      }
  if (!cells.length) return;
  c.save();
  snowMask(c, game);
  c.fillStyle = '#eff8fa';
  c.fill();
  c.clip();
  c.strokeStyle = '#aacbd955';
  c.lineWidth = 4;
  for (let i = 0; i < 22; i++) {
    const shift = (time * 65 + i * 63) % 1000;
    const x = dx ? (dx > 0 ? shift : 900 - shift) : i * 43,
      y = dy ? (dy > 0 ? shift : 780 - shift) : i * 37;
    c.beginPath();
    c.moveTo(x - dy * 55, y - dx * 55);
    c.quadraticCurveTo(x + dx * 15, y + dy * 15, x + dy * 55, y + dx * 55);
    c.stroke();
  }
  for (let i = 0; i < 70; i++) {
    const x = (((i * 173 + dx * time * 135) % 900) + 900) % 900,
      y = (((i * 113 + dy * time * 135) % 780) + 780) % 780;
    c.fillStyle = i % 3 ? '#ffffffbb' : '#c4dce6';
    c.beginPath();
    c.ellipse(x, y, 3 + (i % 4), 2 + (i % 3), 0.3, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  c.save();
  for (const [x, y] of edges)
    for (let i = 0; i < 3; i++) {
      const along = (i + 0.5) * 20,
        phase = time * 5 + x * 0.7 + y * 0.9 + i;
      const px = x * 60 + (dx ? (dx > 0 ? 57 : 3) : along),
        py = y * 60 + (dy ? (dy > 0 ? 57 : 3) : along);
      const puff = 7 + Math.sin(phase) * 2;
      c.fillStyle = '#aecddc88';
      c.beginPath();
      c.ellipse(px - dx * 4, py - dy * 4, puff + 4, puff, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f9ffff';
      c.beginPath();
      c.ellipse(px - dx * 2, py - dy * 2, puff + 1, puff * 0.75, 0, 0, Math.PI * 2);
      c.fill();
    }
  c.restore();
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
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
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

export function arenaIcon(theme) {
  const base = '<ellipse cx="80" cy="96" rx="68" ry="8" fill="#101c3344"/>';
  const art = {
    volcano: `<path d="M15 89 51 25h56l37 64Z" fill="#4b5b64"/><path d="m15 89 39-52 12 47Z" fill="#72818a"/><path d="m87 32 20-7 37 64-37-7Z" fill="#303f4d"/><ellipse cx="79" cy="28" rx="28" ry="8" fill="#263947"/><ellipse cx="79" cy="29" rx="20" ry="5" fill="#ffcc76"/><path d="m68 32-5 17 12 9-4 16 15 17M91 32l8 19-8 12 14 21" fill="none" stroke="#ee8354" stroke-width="8" stroke-linejoin="round"/><path d="m68 34-3 15 13 9-4 14 13 17" fill="none" stroke="#ffdb8a" stroke-width="3"/><path d="M29 76l14-6 4 8m66-14 9 6-4 7" fill="none" stroke="#93a19e" stroke-width="3"/><path d="M69 19q-12-10-3-15m20 15q13-6 6-15" fill="none" stroke="#b7c2c26b" stroke-width="9" stroke-linecap="round"/><circle cx="61" cy="10" r="3" fill="#ffbc6a"/><circle cx="103" cy="14" r="2" fill="#e99158"/><ellipse cx="79" cy="94" rx="42" ry="4" fill="#e7814b66"/>`,
    ice: `<path d="M15 70 36 46 115 44 145 69 126 97 42 100Z" fill="#66a6c1"/><path d="M15 70 36 46 115 44 145 69 124 79 43 80Z" fill="#d5eff5"/><path d="M43 80 82 73 126 97 42 100Z" fill="#9ed0e1"/><path d="M82 73 124 79 145 69 126 97Z" fill="#4787a9"/><path d="M35 61 57 24 78 61Z" fill="#80bdd3"/><path d="M57 24 66 45 57 41 48 48Z" fill="#f6ffff"/><path d="M66 62 91 16 121 62Z" fill="#6baac4"/><path d="M91 16 105 40 94 36 85 43 79 40Z" fill="#f7ffff"/><path d="M34 69Q80 60 122 68" stroke="#f0fcff" stroke-width="3" fill="none"/><path d="M52 86 58 89 55 95M108 82 101 91" stroke="#4b8ba7" stroke-width="2" fill="none"/><path d="M8 94Q23 100 36 94M132 98Q145 103 154 96" stroke="#a5ddec" stroke-width="3" fill="none"/>`,
    jungle: `<path d="M35 88V43h90v45" fill="#637456"/><path d="m28 43 16-14h72l16 14Z" fill="#9aa67a"/><path d="M45 44h70v38H45Z" fill="#849367"/><path d="M67 84V55q13-14 26 0v29" fill="#233e35"/><path d="M51 47v31m57-31v31" stroke="#b9be8d" stroke-width="5"/><path d="M52 39h56" stroke="#ced2a5" stroke-width="3"/><path d="M59 87h43m-49 6h56m-62 6h68" stroke="#849872" stroke-width="5"/><path d="M24 90V47m115 43V44" stroke="#6b543b" stroke-width="9"/><circle cx="23" cy="35" r="19" fill="#3e714a"/><circle cx="37" cy="27" r="17" fill="#59904f"/><circle cx="130" cy="29" r="23" fill="#4c8848"/><circle cx="144" cy="44" r="14" fill="#366b44"/><path d="M48 32q-6 22 2 27t-3 27M112 33q11 16 2 33" stroke="#476b36" stroke-width="4" fill="none"/><path d="M50 60h9m45 6h8m-63 6h8" stroke="#52694e" stroke-width="2"/>`,
    lab: `<path d="M17 88V24h126v64" fill="#425a77"/><path d="m17 24 12-11h102l12 11" fill="#829db1"/><path d="M24 29h112v50H24Z" fill="#8caabf"/><path d="M30 33h100v9H30Z" fill="#274c6c"/><path d="M35 36h17m10 0h20m10 0h29" stroke="#c1eeee" stroke-width="3"/><path d="M35 55v28m90-28v28" stroke="#56718e" stroke-width="11"/><ellipse cx="80" cy="78" rx="29" ry="11" fill="#3c5773"/><path d="M55 74V60q0-35 50 0v14q-25 16-50 0Z" fill="#b1ebed66" stroke="#c6f3f2" stroke-width="2"/><circle cx="80" cy="62" r="10" fill="#4e99ad"/><ellipse cx="80" cy="62" rx="17" ry="7" fill="none" stroke="#c3e9ec" stroke-width="2"/><path d="M10 91h140" stroke="#243c55" stroke-width="13"/><path d="M12 90h136" stroke="#91b7ca" stroke-width="3"/><path d="m20 86 6 4-6 4m17-8 6 4-6 4m80-8 6 4-6 4m17-8 6 4-6 4" stroke="#a7e8df" stroke-width="2" fill="none"/><path d="M39 61h6v8l8 13q2 6-6 6H35q-7 0-4-6l8-13Z" fill="#c8e5ed" stroke="#57758e" stroke-width="2"/><path d="m35 78-2 5h18l-3-5" fill="#6dc9ae"/>`,
  }[theme];
  return `<svg viewBox="0 0 160 110" aria-hidden="true">${base}${art}</svg>`;
}
export function sacredTree(c, x, y) {
  c.save();
  c.translate(x, y);
  const slab = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, 4);
    c.fill();
  };
  slab(-148, -73, 296, 174, '#425748');
  slab(-141, -75, 282, 164, '#7f9065');
  slab(-125, -68, 250, 144, '#637c53');
  slab(-105, -62, 210, 126, '#8e9b70');
  slab(-82, -53, 164, 107, '#657c52');
  slab(-57, -44, 114, 88, '#a0a87d');
  slab(-35, -37, 70, 73, '#73865c');
  for (const [px, py, w, h] of [
    [-27, 48, 54, 52],
    [-27, -84, 54, 39],
    [-149, -12, 44, 42],
    [105, -12, 44, 42],
  ]) {
    slab(px, py, w, h, '#344c3a');
    slab(px + 5, py + 5, w - 10, h - 5, '#162f29');
  }
  c.strokeStyle = '#bcc49499';
  c.lineWidth = 2;
  for (const y of [-60, -38, 8, 35, 67]) {
    c.beginPath();
    c.moveTo(-111, y);
    c.lineTo(-38, y);
    c.moveTo(38, y);
    c.lineTo(111, y);
    c.stroke();
  }
  c.strokeStyle = '#3c673c';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(-125, -57);
  c.quadraticCurveTo(-101, -8, -122, 48);
  c.moveTo(84, -56);
  c.quadraticCurveTo(111, -7, 83, 57);
  c.stroke();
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

// Four engine-driven flying swarms; bounded rendering cost.
export function drawSwarm(c, game, time) {
  if (game.arena !== 'jungle') return;
  c.save();
  for (const [sx, sy, r] of game.swarms ?? []) {
    const x = sx * 60 + 30,
      y = sy * 60 + 30,
      radius = r * 60;
    const glow = c.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, '#d8bc4655');
    glow.addColorStop(1, '#d8bc4600');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 20; i++) {
      const a = i * 2.4 + time * (0.6 + (i % 3) * 0.13) + Math.sin(time * 1.7 + i) * 0.45,
        d =
          (0.25 + 0.65 * Math.sqrt((i + 0.5) / 20)) *
          (0.88 + 0.12 * Math.sin(time * 2.3 + i * 1.7)) *
          radius;
      const bx = x + Math.cos(a) * d,
        by = y + Math.sin(a) * d;
      c.fillStyle = '#f1efcaaa';
      c.beginPath();
      c.ellipse(bx - 3, by - 3, 4, 2, Math.sin(time * 28 + i), 0, Math.PI * 2);
      c.ellipse(bx + 3, by - 3, 4, 2, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e6bd4a';
      c.beginPath();
      c.ellipse(bx, by, 5, 3, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#343825';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(bx, by - 2);
      c.lineTo(bx, by + 2);
      c.stroke();
      c.fillStyle = '#343825';
      c.beginPath();
      c.arc(bx + 4, by, 2, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
}

// Animation uses the authoritative collapse schedule; orbiting debris is cosmetic.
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
  const alpha = Math.max(0, 1 - age / 3.2);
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
