import { classicFloor, classicTurf } from './classic.mjs';
import { dunesFloorTile, dunesRim } from './dunes.mjs';
// Small vector shapes and cached glow textures keep effects inexpensive.
// Pre-rendered blast glows: orange fire, and the Dunes' blue plasma.
function glowCanvas(inner, outer) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(48, 48, 3, 48, 48, 48);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.45, outer + '2b');
  gradient.addColorStop(1, outer + '00');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  return canvas;
}
const FIRE = {
  light: glowCanvas('#ffbd5b66', '#ff6b24'),
  body: '#e95026',
  arm: '#f8792c',
  tongue: '#ffad43',
  tip: '#ffd779',
  core: '#fff0b0',
  spark: '#ffd681',
  ring: '#ffe2a0',
};
const PLASMA = {
  light: glowCanvas('#7fd8ff66', '#2f8cff'),
  body: '#2367d8',
  arm: '#348fe8',
  tongue: '#4fc3ff',
  tip: '#aef0ff',
  core: '#f0fdff',
  spark: '#c4f4ff',
  ring: '#d6f6ff',
};
function box(c, x, y, w, h, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
// Rounded silhouettes, restrained highlights, and a shallow lower face form
// one material language for terrain and future collectible character skins.
const floorPalettes = {
  ice: {
    '#182022': '#315b75',
    '#273032': '#5598b4',
    '#20292c': '#3f7b9a',
    '#303a3b': '#88c6dc',
    '#343e3f': '#94d0e1',
    '#68736c66': '#f1ffff99',
    '#4c5955': '#b6e7f0',
    '#15202488': '#32709288',
    '#6d797255': '#d6faff88',
    '#69766e55': '#d4f8ff88',
  },
  jungle: {
    '#182022': '#142c27',
    '#273032': '#213a2f',
    '#20292c': '#1b332d',
    '#303a3b': '#304b3b',
    '#343e3f': '#35523d',
    '#68736c66': '#a0b48b66',
    '#4c5955': '#5f7852',
  },
  classic: classicFloor,
  lab: {
    '#182022': '#1d2930',
    '#273032': '#2d3b45',
    '#20292c': '#24333d',
    '#303a3b': '#3c4b53',
    '#343e3f': '#42515b',
    '#68736c66': '#9faeaa66',
    '#4c5955': '#647f88',
  },
};
export function floorTile(c, x, y, variant, theme = 'volcano') {
  if (theme === 'desert') return dunesFloorTile(c, x, y, variant);
  const color = value => floorPalettes[theme]?.[value] ?? value;
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // A raised stone slab: faceted top, visible front, and a darker right side.
  box(c, x + 2, y + 10, 56, 49, 6, color('#182022'));
  c.fillStyle = color('#273032');
  c.beginPath();
  c.moveTo(x + 2, y + 39);
  c.lineTo(x + 9, y + 47);
  c.lineTo(x + 53, y + 47);
  c.lineTo(x + 53, y + 57);
  c.lineTo(x + 9, y + 57);
  c.lineTo(x + 2, y + 49);
  c.closePath();
  c.fill();
  c.fillStyle = color('#20292c');
  c.beginPath();
  c.moveTo(x + 53, y + 47);
  c.lineTo(x + 58, y + 10);
  c.lineTo(x + 58, y + 49);
  c.lineTo(x + 53, y + 57);
  c.closePath();
  c.fill();
  c.fillStyle = variant % 2 ? color('#303a3b') : color('#343e3f');
  c.beginPath();
  c.moveTo(x + 8, y + 2);
  c.lineTo(x + 49, y + 2);
  c.lineTo(x + 58, y + 10);
  c.lineTo(x + 53, y + 47);
  c.lineTo(x + 9, y + 47);
  c.lineTo(x + 2, y + 39);
  c.lineTo(x + 2, y + 9);
  c.closePath();
  c.fill();
  c.strokeStyle = color('#68736c66');
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x + 3, y + 10);
  c.lineTo(x + 9, y + 3);
  c.lineTo(x + 48, y + 3);
  c.stroke();
  c.strokeStyle = color('#4c5955');
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(x + 10, y + 47);
  c.lineTo(x + 51, y + 47);
  c.stroke();
  c.strokeStyle = color('#15202488');
  c.beginPath();
  c.moveTo(x + 12, y + 54);
  c.lineTo(x + 47, y + 54);
  c.stroke();
  if (variant % 4 === 0) {
    c.strokeStyle = color('#6d797255');
    c.beginPath();
    c.moveTo(x + 13, y + 32);
    c.lineTo(x + 23, y + 29);
    c.stroke();
    box(c, x + 39, y + 18, 3, 2, 1, color('#69766e55'));
  }
  c.restore();
  if (theme === 'classic') classicTurf(c, x, y, variant);
}
export function mineBlock(c, x, y, cell) {
  c.save();
  box(c, x + 4, y + 12, 52, 44, 10, '#141c22');
  box(c, x + 5, y + 1, 50, 53, 9, '#263139');
  box(c, x + 5, y - 6, 50, 45, 9, cell % 3 ? '#61717a' : '#65747c');
  box(c, x + 9, y - 2, 42, 34, 7, '#4b5d67');
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#a2ada7';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x + 12, y - 1);
  c.quadraticCurveTo(x + 25, y - 5, x + 44, y - 1);
  c.stroke();
  c.strokeStyle = '#2c373c';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x + 38, y + 13);
  c.lineTo(x + 31, y + 25);
  c.lineTo(x + 37, y + 33);
  c.stroke();
  // Small copper inclusions suggest volcanic ore, not structural cracks.
  c.fillStyle = '#d0a56b';
  c.beginPath();
  c.moveTo(x + 15, y + 24);
  c.lineTo(x + 22, y + 20);
  c.lineTo(x + 26, y + 27);
  c.lineTo(x + 18, y + 32);
  c.closePath();
  c.fill();
  box(c, x + 41, y + 34, 5, 4, 1, '#b99a6b');
  c.strokeStyle = '#445963';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x + 12, y + 47);
  c.lineTo(x + 46, y + 47);
  c.stroke();
  c.restore();
}
export function mineCrate(c, x, y, cell) {
  c.save();
  box(c, x + 7, y + 13, 46, 43, 7, '#30271f');
  box(c, x + 7, y - 3, 46, 56, 6, '#805132');
  box(c, x + 7, y - 6, 46, 42, 6, '#c28b52');
  // A simple timber frame and three planks read clearly at phone size.
  box(c, x + 12, y - 1, 36, 32, 3, '#8b5b38');
  for (let i = 0; i < 3; i++) box(c, x + 13 + i * 11, y, 10, 30, 2, i % 2 ? '#a97543' : '#b78049');
  c.strokeStyle = '#dba76b';
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x + 15, y + 26);
  c.lineTo(x + 44, y + 3);
  c.stroke();
  c.strokeStyle = '#edc491';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x + 15, y + 24);
  c.lineTo(x + 43, y + 2);
  c.stroke();
  box(c, x + 9, y - 4, 42, 4, 2, '#e0ad72');
  box(c, x + 9, y + 31, 42, 4, 2, '#a57243');
  for (const xx of [11, 47]) for (const yy of [0, 29]) box(c, x + xx, y + yy, 2, 2, 1, '#645545');
  c.strokeStyle = '#b47e49';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x + 14, y + 44);
  c.lineTo(x + 46, y + 44);
  c.stroke();
  c.restore();
}
function minerTool(c, x, y) {
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  c.strokeStyle = '#594431';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(-6, 9);
  c.lineTo(5, -5);
  c.stroke();
  c.strokeStyle = '#bb8a55';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-6, 8);
  c.lineTo(5, -5);
  c.stroke();
  c.strokeStyle = '#a7b5b3';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(-1, -6);
  c.quadraticCurveTo(6, -8, 11, -1);
  c.stroke();
  c.restore();
}
function outdoorTool(c, x, y, theme) {
  if (theme === 'desert') {
    // A curved knife in a leather sheath.
    c.save();
    c.translate(x, y);
    c.rotate(0.35);
    box(c, -2, -2, 5, 9, 2, '#4a3524');
    c.fillStyle = '#8a5a34';
    c.beginPath();
    c.moveTo(-3, -2);
    c.quadraticCurveTo(-6, -14, 2, -22);
    c.quadraticCurveTo(6, -12, 4, -2);
    c.closePath();
    c.fill();
    box(c, -4, -4, 10, 3, 1, '#d8b66e');
    c.restore();
    return;
  }
  if (theme === 'lab') {
    c.save();
    c.translate(x, y);
    box(c, -4, -9, 8, 18, 3, '#49627c');
    box(c, -2, -7, 4, 12, 2, '#a1e5e8');
    box(c, -3, -11, 6, 4, 1, '#98a6cd');
    c.restore();
    return;
  }
  if (theme !== 'jungle') {
    minerTool(c, x, y);
    return;
  }
  c.save();
  c.translate(x, y);
  c.rotate(0.45);
  box(c, -2, 0, 5, 12, 2, '#6f5138');
  box(c, -4, -1, 9, 3, 1, '#52625b');
  c.fillStyle = '#b9d1cb';
  c.beginPath();
  c.moveTo(-2, -1);
  c.lineTo(-4, -23);
  c.quadraticCurveTo(12, -25, 6, -1);
  c.closePath();
  c.fill();
  c.restore();
}
export function skiMarker(c, x, y, color, time) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.18);
  box(c, -12, -14, 5, 27, 2, color);
  box(c, 7, -19, 5, 31, 2, color);
  box(c, -11, -12, 3, 7, 1, '#d8f4f5');
  box(c, 8, -17, 3, 7, 1, '#d8f4f5');
  c.fillStyle = '#f1f8fa';
  c.beginPath();
  c.ellipse(0, 12, 21, 7, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
export function floatingPickaxe(c, x, y, id, color, time, age, theme = 'volcano') {
  const emerge = Math.min(1, Math.max(0, (age - 0.65) / 0.3));
  if (!emerge) return;
  c.save();
  c.translate(x, y);
  c.globalAlpha = emerge * 0.45;
  c.strokeStyle = '#ffd18a';
  c.lineWidth = 1;
  c.beginPath();
  c.ellipse(-3, 5, 17, 3, 0, 0, Math.PI * 2);
  c.stroke();
  c.globalAlpha = emerge;
  c.translate(0, Math.sin(time * 2 + id * 1.7) * 1.5);
  c.rotate(-0.5 + Math.sin(time * 1.4 + id) * 0.08);
  if (theme === 'ice') {
    // Skis remain visible when a skier falls into polar water.
    box(c, -15, -3, 30, 5, 3, color);
    box(c, -12, 5, 30, 5, 3, color);
    box(c, -2, -3, 6, 5, 2, '#233a4c');
    box(c, 1, 5, 6, 5, 2, '#233a4c');
    c.strokeStyle = '#fff2ce';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(4, 9);
    c.lineTo(9, 9);
    c.stroke();
    c.restore();
    return;
  }
  if (theme === 'jungle' || theme === 'desert') {
    box(c, -12, -5, 20, 6, 3, color);
    outdoorTool(c, 5, 2, theme);
    c.restore();
    return;
  }
  // Lamp and tool share one motion, lashed together with a short cord.
  c.strokeStyle = '#bd9a6c';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-9, 0);
  c.quadraticCurveTo(-9, 8, -2, 4);
  c.stroke();
  c.save();
  c.translate(-10, -3);
  c.fillStyle = '#ffd58a22';
  c.beginPath();
  c.arc(0, 0, 11, 0, Math.PI * 2);
  c.fill();
  box(c, -7, -5, 14, 11, 4, '#263841');
  box(c, -6, -5, 12, 3, 2, color);
  box(c, -5, -3, 10, 8, 3, '#a47d4d');
  box(c, -4, -2, 8, 6, 2, '#f6d79c');
  box(c, -2, -2, 3, 2, 1, '#fff1c6');
  c.restore();
  minerTool(c, 0, 0);
  // A colored grip identifies whose tool was left behind.
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-4, 6);
  c.lineTo(-1, 2);
  c.stroke();
  c.restore();
}
// Frostfall skis on the snow under a character, seen from the south: front
// ends with upturned tips toward the camera, short tails when facing away,
// and a pair along the travel direction when facing sideways.
function skis(c, color, facingX, facingY, stride, dead) {
  c.save();
  c.lineJoin = c.lineCap = 'round';
  const ski = (x, y, w, h) => {
    c.fillStyle = '#3b4e5a';
    c.beginPath();
    c.roundRect(x - 1, y - 1, w + 2, h + 2, 3);
    c.fill();
    c.fillStyle = '#eef6f8';
    c.beginPath();
    c.roundRect(x, y, w, h, 2.5);
    c.fill();
  };
  if (Math.abs(facingX) > 0.5 && !dead) {
    const f = Math.sign(facingX);
    for (const [row, offset] of [
      [12, stride],
      [16, -stride],
    ]) {
      const tail = -18 * f + offset,
        tip = 19 * f + offset;
      ski(Math.min(tail, tip), row, Math.abs(tip - tail), 3);
      c.fillStyle = color;
      c.fillRect(Math.min(tail, tip) + 10, row + 0.5, Math.abs(tip - tail) - 20, 2);
      c.strokeStyle = '#3b4e5a';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(tip, row + 1.5);
      c.quadraticCurveTo(tip + 4 * f, row + 1, tip + 5 * f, row - 3);
      c.stroke();
    }
  } else {
    // Facing the camera or away, the pair sits in a slight V (a snowplough
    // stance), so the skis never read as legs.
    const toward = facingY >= -0.5 || dead;
    for (const [side, offset] of [
      [-1, stride],
      [1, -stride],
    ]) {
      c.save();
      c.translate(side * 7, 13 + offset);
      c.rotate(side * (toward ? 0.3 : -0.3));
      ski(-2.5, -8, 5, 18);
      c.fillStyle = color;
      c.fillRect(-1.5, -1, 3, 4);
      if (toward) {
        c.strokeStyle = '#3b4e5a';
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(0, 8, 2.5, 0, Math.PI);
        c.stroke();
      }
      c.restore();
    }
  }
  c.restore();
}
// The character: one round figure on every map, with spiky hair (they like
// blowing things up), tactical sunglasses and a sly smile. Small hands swing
// and feet step while walking; each map dresses it in its own outfit:
//   default  hoodie in the player's colour (lobby, base for future characters)
//   classic  the default plus a camouflage combat helmet on top
//   volcano  miner's hard hat with a lamp, overalls and a pickaxe
//   jungle   expedition shirt, cowboy hat and a machete
//   ice      parka with a fur hood and skis        lab  sealed suit and visor
//   desert   hooded desert cloak with a face wrap
const SKIN = '#c69a77',
  SKIN_SHADE = '#b48863',
  HAIR = '#33241d',
  INK = '#1b262d';
export function explorer(c, x, y, id, color, time, motion, dead = false, theme = 'volcano') {
  const cold = theme === 'ice',
    jungle = theme === 'jungle',
    lab = theme === 'lab',
    classic = theme === 'classic',
    desert = theme === 'desert',
    volcano = theme === 'volcano';
  const facingX = motion?.faceX ?? 0,
    facingY = motion?.faceY ?? 1,
    front = facingY >= -0.5 || dead,
    turn = front ? facingX * 2 : 0,
    pace = motion?.pace ?? 0,
    step = Math.sin(motion?.phase ?? 0) * pace;
  const bounce = Math.abs(Math.sin(motion?.phase ?? 0)) * pace * 2;
  c.save();
  c.translate(x, y);
  c.fillStyle = '#07121a77';
  c.beginPath();
  c.ellipse(0, 14, 13, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.translate((motion?.leanX ?? 0) * 3, -bounce - (motion?.jump ?? 0));
  c.rotate((motion?.leanX ?? 0) * 0.1);
  // A tool on the back peeks out when seen from the front or side.
  if ((volcano || jungle || desert) && front) {
    c.save();
    if (jungle && (Math.abs(facingX) > 0.5 || facingY > 0.5)) {
      c.translate(7, 2);
      c.scale(0.6, 0.85);
      outdoorTool(c, 5, 1, theme);
    } else outdoorTool(c, jungle ? 15 : 10, jungle ? 5 : 1, theme);
    c.restore();
  }
  if (cold) {
    const stride = Math.sin(motion?.phase ?? 0) * (motion?.pace ?? 0) * 2;
    skis(c, color, facingX, facingY, stride, dead);
    // A small bundled pair on the back, without widening the silhouette.
    c.strokeStyle = '#7c9caa';
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.beginPath();
    for (const dx of [0, 4]) {
      c.moveTo(6 + dx, 12);
      c.lineTo(11 + dx, -12);
      c.moveTo(8 + dx, 10);
      c.lineTo(4 + dx, 10);
    }
    c.stroke();
    // A compact parka hood preserves the toy silhouette and player color.
    box(c, -16, -17, 32, 33, 14, '#253541');
    box(c, -15, -17, 30, 31, 13, '#597788');
    box(c, -12, 8, 24, 6, 5, '#20354144');
    if (facingY >= -0.5 || dead) {
      box(c, -13, -12, 26, 25, 12, '#bfa887');
      box(c, -12, -13, 24, 24, 11, '#f0e1c3');
      box(c, -9, -8, 18, 18, 9, '#b8896c');
      box(c, -8, -7, 16, 16, 8, '#d6ab87');
      c.strokeStyle = '#fff4dc';
      c.lineWidth = 2;
      c.lineCap = 'round';
      for (const a of [-2.8, -2.1, -1.4, -0.7, 0.1]) {
        c.beginPath();
        c.moveTo(Math.cos(a) * 11, Math.sin(a) * 11 - 1);
        c.lineTo(Math.cos(a) * 12, Math.sin(a) * 12 - 1);
        c.stroke();
      }
      box(c, -9, 10, 18, 5, 3, color);
      box(c, 4, 12, 5, 7, 2, color);
    } else {
      box(c, -10, -12, 20, 23, 10, '#20354122');
      c.strokeStyle = '#ffffff66';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(0, -10);
      c.lineTo(0, 7);
      c.stroke();
      box(c, -9, 10, 18, 4, 2, '#eee0c3');
      c.strokeStyle = '#a8c6d0';
      c.lineWidth = 2;
      c.beginPath();
      for (const dx of [0, 4]) {
        c.moveTo(-7 + dx, 11);
        c.lineTo(5 + dx, -10);
        c.moveTo(-10 + dx, 9);
        c.lineTo(-4 + dx, 12);
      }
      c.stroke();
      box(c, -2, -1, 8, 3, 1, '#405668');
    }
  } else if (lab) {
    // A sealed, padded suit: the hood, cuffs and back panel identify the player.
    box(c, -16, -17, 32, 33, 14, '#263b49');
    box(c, -15, -17, 30, 31, 14, '#d8dbc9');
    box(c, -14, -16, 28, 8, 6, color);
    box(c, -15, 6, 4, 7, 3, color);
    box(c, 11, 6, 4, 7, 3, color);
    box(c, -10, 11, 20, 4, 3, '#9faea6');
    box(c, -7, 12, 14, 2, 1, color);
    if (facingY >= -0.5 || dead) {
      const off = facingX * 2;
      box(c, -13 + off, -8, 26, 19, 8, '#354d58');
      box(c, -11 + off, -6, 22, 15, 6, '#101e2a');
      c.strokeStyle = '#93b3bd66';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-8 + off, -3);
      c.quadraticCurveTo(-2 + off, -6, 6 + off, -3);
      c.stroke();
      if (motion?.happy && !dead) {
        // The sealed visor stays shut; two curved readouts express the win.
        c.strokeStyle = '#a6ddd0';
        c.lineWidth = 1.5;
        c.beginPath();
        for (const eye of [-5, 4]) {
          c.moveTo(eye - 2, 2);
          c.quadraticCurveTo(eye, -2, eye + 2, 2);
        }
        c.stroke();
      }
      box(c, -4, 10, 8, 5, 2, '#5d7375');
      box(c, -2, 11, 4, 2, 1, '#b9c9bb');
    } else {
      box(c, -10, -6, 20, 19, 6, color);
      box(c, -7, -3, 14, 13, 4, '#668181');
      box(c, -5, 0, 10, 3, 1, '#ccddd3');
    }
  } else {
    // Boots step under the body, then the body in the outfit's main colour.
    const body = jungle
      ? '#b39a68'
      : desert
        ? '#8b6f4c'
        : classic
          ? '#687154'
          : volcano
            ? '#806955'
            : color;
    box(c, -16, -17, 32, 33, 13, INK);
    box(c, -15, -17, 30, 31, 12, body);
    box(c, -15, 8, 30, 8, 5, '#00000026'); // lower body in shade
    outfitBody(c, theme, color, front, turn);
    // Boots step at the bottom of the body.
    const boots = desert ? '#4d3c2b' : jungle ? '#5a4330' : volcano ? '#3a3027' : '#252e35';
    for (const side of [-1, 1]) box(c, side * 6 - 4, 12.5 - side * step * 1.6, 8, 5, 2.5, boots);
    if (front) {
      box(c, -12 + turn, -11, 24, 22, 9, SKIN_SHADE);
      box(c, -11.5 + turn, -11, 22, 20, 8, SKIN);
    } else if (!desert) box(c, -12, -12, 24, 18, 9, HAIR); // back of the head
    // Under a hat or helmet only the fringe and sides of the hair show.
    if (!desert) spikyHair(c, turn, front, theme === 'default');
    outfitTop(c, theme, color, front, turn);
    // Hands swing opposite to the feet.
    const glove = classic
      ? '#494d3e'
      : jungle
        ? color
        : desert
          ? '#5c4a36'
          : volcano
            ? '#7a5a3a'
            : SKIN;
    for (const side of [-1, 1]) {
      box(c, side * 16 - 3.5, 3 + side * step * 1.8, 7, 7, 3.5, INK);
      box(c, side * 16 - 2.5, 4 + side * step * 1.8, 5, 5, 2.5, glove);
    }
  }
  if (!lab && front) face(c, facingX * 3, theme, motion, dead);
  else if (!lab && !cold && !classic && theme !== 'default') outdoorTool(c, 0, 2, theme);
  c.restore();
}
// Three swept locks give the bare head a directional silhouette at tile size.
function spikyHair(c, turn, front, crown) {
  c.save();
  c.translate(turn, 0);
  c.fillStyle = HAIR;
  c.beginPath();
  c.moveTo(-12, -2);
  c.quadraticCurveTo(-15, -9, -12, -15);
  if (crown) {
    c.lineTo(-16, -18);
    c.quadraticCurveTo(-11, -21, -6, -18);
    c.lineTo(-8, -23);
    c.quadraticCurveTo(0, -23, 4, -18);
    c.lineTo(4, -22);
    c.quadraticCurveTo(14, -19, 13, -10);
  } else c.quadraticCurveTo(1, -21, 13, -12);
  c.lineTo(12, -3);
  c.quadraticCurveTo(9, -6, 8, -10);
  if (front) {
    c.quadraticCurveTo(5, -6, -3, -5);
    c.lineTo(0, -9);
    c.quadraticCurveTo(-6, -6, -10, -7);
  } else c.quadraticCurveTo(0, 1, -11, -4);
  c.closePath();
  c.fill();
  if (crown) {
    c.strokeStyle = '#705044';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-8, -17);
    c.quadraticCurveTo(-3, -18, 3, -14);
    c.stroke();
  }
  c.restore();
}
// Outfit details on the body (under the face and head).
function outfitBody(c, theme, color, front, turn) {
  if (theme === 'volcano') {
    // Overalls with straps and brass buckles.
    box(c, -13, 5, 26, 11, 5, '#3d4a56');
    if (front)
      for (const side of [-1, 1]) {
        box(c, side * 8 - 2 + turn, -2, 4, 9, 1.5, '#3d4a56');
        box(c, side * 8 - 1.5 + turn, 5, 3, 3, 1, '#e8c35a');
      }
  } else if (theme === 'jungle') {
    // Expedition shirt: chest pockets and a neckerchief in the player's colour.
    if (front)
      for (const side of [-1, 1]) {
        box(c, side * 8 - 3.5 + turn, 9, 7, 5, 1.5, '#9c8455');
        box(c, side * 8 - 3.5 + turn, 9, 7, 1.5, 0.8, '#7f6a42');
      }
    box(c, -9 + turn, 8, 18, 4, 2, color);
  } else if (theme === 'desert') {
    // A long hooded cloak: folds, a sash in the player's colour.
    c.strokeStyle = '#6c5539';
    c.lineWidth = 1.5;
    c.beginPath();
    for (const fx of [-8, 0, 8]) {
      c.moveTo(fx, 6);
      c.lineTo(fx + 1, 15);
    }
    c.stroke();
    box(c, -15, 6, 30, 4, 2, color);
  } else box(c, -7 + turn, 10, 14, 3, 1.5, '#ffffff33'); // hoodie collar
}
// Headwear and face coverings, over the hair.
function outfitTop(c, theme, color, front, turn) {
  if (theme === 'classic') {
    c.save();
    c.translate(turn * 0.6, 0);
    // Ear straps hang behind the rim and follow the sides of the jaw.
    for (const side of [-1, 1]) {
      c.strokeStyle = '#344133';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(side * 14, -8);
      c.quadraticCurveTo(side * 14, 2, side * 9, 7);
      c.stroke();
      box(c, side * 12 - 1.8, 1, 3.6, 2.5, 1, '#b4ad7a');
    }
    c.save();
    c.beginPath();
    c.moveTo(-17, -7);
    c.bezierCurveTo(-18, -28, 13, -31, 17, -12);
    c.quadraticCurveTo(18, -7, 15, -6);
    c.quadraticCurveTo(0, -9, -17, -5);
    c.closePath();
    c.fillStyle = '#849562';
    c.fill();
    c.clip();
    for (const [x, y, rx, ry, shade] of [
      [-12, -16, 8, 4, '#526347'],
      [1, -21, 7, 3, '#a9b883'],
      [13, -15, 8, 5, '#495942'],
      [-2, -10, 9, 4, '#61744e'],
    ]) {
      c.fillStyle = shade;
      c.beginPath();
      c.ellipse(x, y, rx, ry, -0.32, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    c.strokeStyle = '#303d32';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-17, -6);
    c.quadraticCurveTo(0, -11, 17, -7);
    c.stroke();
    box(c, 6, -12, 6, 3, 1, color);
    c.restore();
  } else if (theme === 'volcano') {
    // Ochre hard hat with a team-colour safety band.
    c.save();
    c.beginPath();
    c.roundRect(-14 + turn, -22, 28, 13, [11, 11, 3, 3]);
    c.fillStyle = '#bd8e50';
    c.fill();
    c.restore();
    box(c, -14 + turn, -12, 28, 3, 1, color);
    box(c, -9 + turn, -21, 6, 2, 1, '#ffffff55');
    box(c, -16 + turn, -10, 32, 3, 1.5, '#26364099');
    if (front) {
      box(c, -6 + turn, -19, 12, 9, 4, '#70563b');
      box(c, -4 + turn, -18, 8, 7, 3, '#ddb879');
      box(c, -3 + turn, -17, 6, 5, 2.5, '#fff0b6');
    }
  } else if (theme === 'jungle') {
    // Cowboy hat: a wide brim, a dented crown and a band in the player's colour.
    c.fillStyle = '#5e3f26';
    c.beginPath();
    c.ellipse(turn, -11, 20, 5, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#7a5232';
    c.beginPath();
    c.moveTo(-10 + turn, -11);
    c.quadraticCurveTo(-10 + turn, -24, -3 + turn, -22);
    c.quadraticCurveTo(turn, -19, 3 + turn, -22);
    c.quadraticCurveTo(10 + turn, -24, 10 + turn, -11);
    c.closePath();
    c.fill();
    box(c, -10 + turn, -15, 20, 3.5, 1.5, color);
    c.strokeStyle = '#8f6741';
    c.lineWidth = 1.2;
    c.beginPath();
    c.ellipse(turn, -11, 19, 4.2, 0, Math.PI * 1.05, Math.PI * 1.95);
    c.stroke();
  } else if (theme === 'desert') {
    // The hood frames the face; a wrap covers the mouth and nose.
    if (front) {
      c.save();
      c.beginPath();
      c.roundRect(-15, -18, 30, 26, 12);
      c.roundRect(-11 + turn, -9, 22, 15, 7);
      c.fillStyle = '#a3865c';
      c.fill('evenodd');
      c.restore();
      box(c, -11 + turn, 3, 22, 8, 4, '#6e5a3f');
      box(c, -11 + turn, 3, 22, 2, 1, '#57472f');
      box(c, -15, -18, 30, 3, 1.5, color);
    } else {
      box(c, -14, -18, 28, 24, 11, '#a3865c');
      box(c, -14, -18, 28, 3, 1.5, color);
    }
  }
}
// One face for every map: tactical sunglasses and a sly, lopsided smile (a
// wide grin when celebrating; crossed-out eyes when eliminated).
function face(c, offset, theme, motion, dead) {
  if (dead)
    for (const eye of [-5, 5]) {
      const ex = eye + offset;
      c.strokeStyle = '#202d36';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(ex - 2, 1);
      c.lineTo(ex + 2, 5);
      c.moveTo(ex + 2, 1);
      c.lineTo(ex - 2, 5);
      c.stroke();
    }
  else {
    // Wraparound shades with one continuous brow and two tapered lenses.
    c.save();
    c.translate(offset, theme === 'ice' ? 0 : -2);
    c.fillStyle = '#182831';
    c.beginPath();
    c.moveTo(-11, -0.5);
    c.quadraticCurveTo(-2, -2, 10.5, -1);
    c.lineTo(10, 2);
    c.quadraticCurveTo(9, 7, 3, 5);
    c.quadraticCurveTo(1.5, 4, 1, 2);
    c.lineTo(-0.5, 2);
    c.quadraticCurveTo(-1, 6, -5, 6);
    c.quadraticCurveTo(-10, 6, -10.5, 2);
    c.closePath();
    c.fill();
    c.strokeStyle = '#9ab9be';
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(-8, 1);
    c.lineTo(-4, 0.5);
    c.moveTo(4, 0);
    c.lineTo(8, 0.2);
    c.stroke();
    c.restore();
  }
  if (theme === 'desert') return;
  if (!motion?.happy || dead) {
    c.strokeStyle = '#704b42';
    c.lineWidth = 1.35;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(offset - 2.8, 7);
    c.quadraticCurveTo(offset + 0.8, 8.8, offset + 3.7, 6.4);
    c.stroke();
    return;
  }
  c.fillStyle = '#603a32';
  c.beginPath();
  c.moveTo(offset - 4, 6.3);
  c.quadraticCurveTo(offset + 0.4, 8.5, offset + 6, 4.8);
  c.quadraticCurveTo(offset + 3, 15, offset - 4, 6.3);
  c.fill();
  if (!dead) {
    c.strokeStyle = '#fff0d6';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(offset + 1, 7.2);
    c.lineTo(offset + 4.4, 6.1);
    c.stroke();
  }
}
// Trace the actual union boundary, including concave corners and floor islands.
// Geometry is built only when terrain changes, never during animation.
export function lavaHoles(c, cells, theme = 'volcano') {
  const occupied = new Set(cells.map(([x, y]) => `${x},${y}`));
  const edges = [];
  const has = (x, y) => occupied.has(`${x},${y}`);
  for (const [x, y] of cells) {
    if (!has(x, y - 1)) edges.push([x, y, x + 1, y, 0]);
    if (!has(x + 1, y)) edges.push([x + 1, y, x + 1, y + 1, 1]);
    if (!has(x, y + 1)) edges.push([x + 1, y + 1, x, y + 1, 2]);
    if (!has(x - 1, y)) edges.push([x, y + 1, x, y, 3]);
  }
  const starts = new Map();
  for (const e of edges) {
    const key = `${e[0]},${e[1]}`;
    if (!starts.has(key)) starts.set(key, []);
    starts.get(key).push(e);
  }
  const used = new Set(),
    path = new Path2D();
  const rimLoops = [];
  for (const first of edges) {
    if (used.has(first)) continue;
    const points = [];
    let e = first;
    do {
      used.add(e);
      points.push([e[0] * 60, e[1] * 60]);
      if (e[2] === first[0] && e[3] === first[1]) break;
      const next = (starts.get(`${e[2]},${e[3]}`) ?? []).filter(n => !used.has(n));
      // At diagonal contacts turn right, keeping separate openings separate.
      next.sort((a, b) => ((a[4] - e[4] + 3) % 4) - ((b[4] - e[4] + 3) % 4));
      e = next[0];
    } while (e);
    const corners = points.filter((p, i) => {
      const before = points[(i + points.length - 1) % points.length],
        after = points[(i + 1) % points.length];
      return (p[0] - before[0]) * (after[1] - p[1]) !== (p[1] - before[1]) * (after[0] - p[0]);
    });
    const radius = 25;
    for (let i = 0; i < corners.length; i++) {
      const p = corners[i],
        before = corners[(i + corners.length - 1) % corners.length],
        after = corners[(i + 1) % corners.length];
      const approach = Math.hypot(before[0] - p[0], before[1] - p[1]);
      const leave = Math.hypot(after[0] - p[0], after[1] - p[1]);
      const ax = p[0] + ((before[0] - p[0]) / approach) * radius,
        ay = p[1] + ((before[1] - p[1]) / approach) * radius;
      const bx = p[0] + ((after[0] - p[0]) / leave) * radius,
        by = p[1] + ((after[1] - p[1]) / leave) * radius;
      if (!i) path.moveTo(ax, ay);
      else path.lineTo(ax, ay);
      path.quadraticCurveTo(p[0], p[1], bx, by);
    }
    path.closePath();
    // Sample one continuous rounded boundary; depth follows its normal.
    const rim = [];
    for (let i = 0; i < corners.length; ++i) {
      const p = corners[i],
        before = corners[(i + corners.length - 1) % corners.length],
        after = corners[(i + 1) % corners.length];
      const aLen = Math.hypot(before[0] - p[0], before[1] - p[1]),
        bLen = Math.hypot(after[0] - p[0], after[1] - p[1]);
      const a = [
        p[0] + ((before[0] - p[0]) / aLen) * radius,
        p[1] + ((before[1] - p[1]) / aLen) * radius,
      ];
      const b = [
        p[0] + ((after[0] - p[0]) / bLen) * radius,
        p[1] + ((after[1] - p[1]) / bLen) * radius,
      ];
      for (let sample = 0; sample <= 12; ++sample) {
        const t = sample / 12,
          u = 1 - t;
        const x = u * u * a[0] + 2 * u * t * p[0] + t * t * b[0],
          y = u * u * a[1] + 2 * u * t * p[1] + t * t * b[1];
        const dx = u * (p[0] - a[0]) + t * (b[0] - p[0]),
          dy = u * (p[1] - a[1]) + t * (b[1] - p[1]);
        const length = Math.hypot(dx, dy),
          nx = -dy / length,
          ny = dx / length;
        rim.push({ x, y, nx, ny, depth: 0.3 * Math.abs(nx) + Math.max(0, ny) });
      }
    }
    rimLoops.push(rim);
  }
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.fill(path, 'evenodd');
  c.restore();
  c.save();
  c.clip(path, 'evenodd');
  c.lineJoin = 'round';
  // Continuous ribbons blend south depth into thin sides and zero north depth.
  for (const [depth, color] of theme === 'desert'
    ? dunesRim
    : theme === 'ice'
      ? [
          [17, '#16384faa'],
          [13, '#39738e'],
          [10, '#69a5bc'],
          [7, '#b0dbe7'],
        ]
      : [
          [17, '#182329aa'],
          [13, '#202b31'],
          [10, '#2c373b'],
          [7, '#3b4145'],
        ]) {
    c.fillStyle = color;
    for (const rim of rimLoops) {
      c.beginPath();
      rim.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      for (let i = rim.length - 1; i >= 0; --i) {
        const p = rim[i];
        c.lineTo(p.x + p.nx * depth * p.depth, p.y + p.ny * depth * p.depth);
      }
      c.closePath();
      c.fill();
    }
  }
  c.restore();
}
// Arena coordinates keep currents and bubbles continuous across every opening.
// Work is bounded by arena size, independent of the number of holes.
export function lavaSurface(c, width, height, time) {
  c.save();
  c.fillStyle = '#ad3d22';
  c.fillRect(0, 0, width, height);
  c.lineCap = 'round';
  // Dark cooling crust floats over incandescent seams, rather than watery
  // pools.
  for (let i = 0; i < Math.ceil((width * height) / 4200); i++) {
    const x =
      (i * 173.21 +
        Math.sin(time * (0.22 + (i % 3) * 0.04) + i) * 12 +
        Math.sin(time * 0.47 + i * 2) * 3) %
      width;
    const y = (i * 97.13 + Math.cos(time * (0.19 + (i % 4) * 0.03) + i) * 9) % height;
    const radius = 12 + (i % 4) * 4;
    const warmth = 0.28 + 0.12 * Math.sin(time * 0.8 + i * 2.3);
    c.fillStyle = `rgba(232,132,50,${warmth})`;
    c.beginPath();
    c.ellipse(x, y, radius + 3, radius * 0.67 + 3, Math.sin(i) * 0.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = i % 2 ? '#763522' : '#8b3822';
    c.beginPath();
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3,
        r = radius * (0.8 + 0.15 * Math.sin(i + j * 3));
      const xx = x + Math.cos(a) * r,
        yy = y + Math.sin(a) * r * 0.65;
      if (!j) c.moveTo(xx, yy);
      else c.lineTo(xx, yy);
    }
    c.closePath();
    c.fill();
  }
  for (let i = 0; i < Math.ceil((width * height) / 10500); i++) {
    const phase =
      (time * (0.18 + (i % 7) * 0.025) + i * 0.61803398875 + Math.sin(time * 0.35 + i) * 0.035) % 1;
    const x = (i * 137.51 + Math.sin(time * 0.3 + i) * 4) % width,
      y = (i * 83.17 + Math.cos(time * 0.23 + i) * 3) % height;
    if (phase < 0.68) {
      c.globalAlpha = Math.sin((phase / 0.68) * Math.PI) * 0.8;
      c.fillStyle = '#f5a944';
      c.beginPath();
      c.ellipse(x, y, 2 + phase * (7 + (i % 3)), 1 + phase * 4, 0, 0, Math.PI * 2);
      c.fill();
    } else if (phase > 0.78)
      lavaSplash(
        c,
        x,
        y,
        ((phase - 0.78) / 0.22) * 0.65,
        i % 9 === 0 ? 0.85 : 0.4 + (i % 3) * 0.12,
      );
  }
  c.restore();
}
export function lavaSplash(c, x, y, age, strength = 1) {
  const p = age / 0.65;
  if (p < 0 || p >= 1) return;
  c.save();
  c.globalAlpha = Math.sin(Math.PI * Math.min(1, p * 2)) * (1 - p) * 0.9;
  c.strokeStyle = '#ffd16a';
  c.lineWidth = 2.5 * (1 - p) + 0.5;
  c.beginPath();
  c.ellipse(x, y, (5 + p * 21) * strength, (2 + p * 7) * strength, 0, 0, Math.PI * 2);
  c.stroke();
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * (3 + p * 5) * strength,
      rise = Math.sin(p * Math.PI) * (14 + (i % 3) * 7) * strength;
    box(c, x + spread, y - rise, 3 * strength, 5 * strength, 1.5, '#ffc252');
  }
  c.restore();
}
// Seconds an explosion trail stays visible.
export const TRAIL_SECONDS = 1.6;
// Fire splits the stone: a jagged fissure with molten rock inside that cools
// and darkens. Dunes plasma instead leaves a smooth line of fused blue glass.
export function coolingStone(c, px, py, age, links = 10, glass = false) {
  if (!glass) return fireFissure(c, px, py, age, links);
  const p = Math.min(1, age / TRAIL_SECONDS);
  c.save();
  // Neighboring strokes meet without overlapping translucent end caps.
  c.beginPath();
  c.rect(px, py, 60, 60);
  c.clip();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  const ends = [
    [30, 0],
    [60, 30],
    [30, 60],
    [0, 30],
  ];
  const points = [];
  for (let d = 0; d < 4; d++) if (links & (1 << d)) points.push(ends[d]);
  const center = [px + 30, py + 30];
  if (points.length === 2) {
    c.moveTo(px + points[0][0], py + points[0][1]);
    if (links === 10) {
      c.bezierCurveTo(px + 52, py + 30, px + 45, py + 34, px + 30, py + 30);
      c.bezierCurveTo(px + 15, py + 26, px + 8, py + 30, px, py + 30);
    } else if (links === 5) {
      c.bezierCurveTo(px + 30, py + 8, px + 26, py + 15, px + 30, py + 30);
      c.bezierCurveTo(px + 34, py + 45, px + 30, py + 52, px + 30, py + 60);
    } else c.quadraticCurveTo(...center, px + points[1][0], py + points[1][1]);
  } else {
    for (const [x, y] of points) {
      c.moveTo(...center);
      c.bezierCurveTo(
        px + 30 + (x - 30) * 0.4 + (x === 30 ? 2 : 0),
        py + 30 + (y - 30) * 0.4 + (y === 30 ? 2 : 0),
        px + x - (x - 30) * 0.25,
        py + y - (y - 30) * 0.25,
        px + x,
        py + y,
      );
    }
    if (!points.length) {
      c.moveTo(px + 27, py + 30);
      c.lineTo(px + 33, py + 30);
    }
  }
  c.globalAlpha = (1 - p) * 0.35;
  c.strokeStyle = '#2a5f80';
  c.lineWidth = 7;
  c.stroke();
  c.globalAlpha = (1 - p) * 0.45;
  c.strokeStyle = '#57b8e8';
  c.lineWidth = 5;
  c.stroke();
  c.globalAlpha = Math.pow(1 - p, 2) * 0.8;
  c.strokeStyle = '#e4fbff';
  c.lineWidth = 2.8;
  c.stroke();
  c.restore();
}

// Jagged fissure from the tile centre to each linked edge midpoint, so trails
// in neighbouring tiles meet. Offsets are fixed per tile, so it never flickers.
function fireFissure(c, px, py, age, links) {
  const p = Math.min(1, age / TRAIL_SECONDS),
    heat = Math.pow(1 - p, 1.6);
  const seed = (px * 7 + py * 13) % 97;
  const jitter = i => ((Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1) * 7;
  const ends = [
    [30, 0],
    [60, 30],
    [30, 60],
    [0, 30],
  ];
  c.save();
  c.beginPath();
  c.rect(px, py, 60, 60);
  c.clip();
  c.lineCap = 'round';
  c.lineJoin = 'miter';
  const path = new Path2D(),
    branches = new Path2D();
  let any = false;
  for (let d = 0; d < 4; d++) {
    if (!(links & (1 << d))) continue;
    any = true;
    const [ex, ey] = ends[d],
      nx = ey === 30 ? 0 : 1, // perpendicular to the segment
      ny = ey === 30 ? 1 : 0;
    path.moveTo(px + 30, py + 30);
    for (let k = 1; k <= 3; k++) {
      const t = k / 4,
        off = jitter(d * 5 + k) * (k === 2 ? 1 : 0.7);
      path.lineTo(px + 30 + (ex - 30) * t + nx * off, py + 30 + (ey - 30) * t + ny * off);
      if (k === 2) {
        // A short hairline branch off the middle of each arm.
        const bx = px + 30 + (ex - 30) * t + nx * off,
          by = py + 30 + (ey - 30) * t + ny * off,
          side = jitter(d * 5 + 9) > 0 ? 1 : -1;
        branches.moveTo(bx, by);
        branches.lineTo(
          bx + nx * side * 9 + (ex - 30) * 0.12,
          by + ny * side * 9 + (ey - 30) * 0.12,
        );
      }
    }
    path.lineTo(px + ex, py + ey);
  }
  if (!any) {
    path.moveTo(px + 24, py + 28);
    path.lineTo(px + 30, py + 32);
    path.lineTo(px + 36, py + 29);
  }
  // Dark split in the rock, a warm glow around hot magma, and the magma itself.
  c.globalAlpha = 0.75 * (1 - p * p);
  c.strokeStyle = '#140c0a';
  c.lineWidth = 5;
  c.stroke(path);
  c.lineWidth = 2;
  c.stroke(branches);
  c.globalAlpha = heat * 0.35;
  c.strokeStyle = '#ff8a3a';
  c.lineWidth = 7;
  c.stroke(path);
  c.globalAlpha = heat;
  c.strokeStyle = `rgb(255,${Math.round(196 - 110 * p)},${Math.round(92 - 60 * p)})`;
  c.lineWidth = 1.8;
  c.stroke(path);
  c.lineWidth = 0.9;
  c.stroke(branches);
  c.restore();
}
// Ice after one, two and three hits: one spiderweb fracture from the impact
// point that grows with each hit, then a ring joining its splits and flakes.
export function iceFracture(c, px, py, level) {
  const cx = px + 31,
    cy = py + 25,
    rays = 5, // the same five splits at every level, each hit lengthens them
    reach = [0, 11, 20, 27][Math.min(level, 3)];
  const ray = (i, r) => {
    const a = (i / rays) * Math.PI * 2 + 0.35,
      wobble = Math.sin(i * 2.7) * 0.12;
    return [cx + Math.cos(a + wobble) * r, cy + Math.sin(a + wobble) * r * 0.78];
  };
  c.save();
  c.beginPath();
  c.roundRect(px + 3, py + 2, 54, 46, 8);
  c.clip();
  const splits = new Path2D();
  for (let i = 0; i < rays; i++) {
    if (level === 1 && i % 2) continue; // a first hit opens three of them
    splits.moveTo(cx, cy);
    for (const f of [0.35, 0.7, 1]) splits.lineTo(...ray(i + (f === 0.7 ? 0.06 : 0), reach * f));
  }
  if (level >= 3)
    for (const r of [13]) {
      splits.moveTo(...ray(0, r));
      for (let i = 1; i <= rays; i++) splits.lineTo(...ray(i % rays, r + (i % 2) * 2));
    }
  if (level >= 3) {
    c.fillStyle = 'rgba(30, 70, 92, 0.22)';
    c.beginPath();
    c.ellipse(cx, cy, 11, 8, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#2b5870';
  c.lineWidth = level >= 3 ? 2.4 : 1.8;
  c.stroke(splits);
  c.translate(0.8, -0.8);
  c.strokeStyle = '#f2fcffcc';
  c.lineWidth = 0.8;
  c.stroke(splits);
  if (level >= 3) {
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      const [fx, fy] = ray(i * 2 + 0.5, 8);
      c.beginPath();
      c.moveTo(fx, fy - 2);
      c.lineTo(fx + 2.5, fy);
      c.lineTo(fx, fy + 1.5);
      c.closePath();
      c.fill();
    }
  }
  c.restore();
}
export function floorCrack(c, px, py, progress, theme = 'volcano') {
  // Restore the branched crack silhouette, with a sunken dark fissure and
  // a narrow warm line below the stone edge, rather than tile-to-tile links.
  c.save();
  const stage = progress < 0.3 ? 0 : progress < 0.65 ? 1 : 2;
  // Every stage sits on the slab's raised top face in the same place, so a
  // crack only lengthens and branches as it grows; it never moves.
  c.beginPath();
  c.moveTo(px + 8, py + 2);
  c.lineTo(px + 49, py + 2);
  c.lineTo(px + 58, py + 10);
  c.lineTo(px + 53, py + 47);
  c.lineTo(px + 9, py + 47);
  c.lineTo(px + 2, py + 39);
  c.lineTo(px + 2, py + 9);
  c.closePath();
  c.clip();
  c.translate(px, py);
  c.scale(1, 0.83);
  c.translate(-px, -py);
  // Fractures deepen without moving the entire drawing.
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#101a23';
  c.lineWidth = stage === 0 ? 2 : stage === 1 ? 4 : 6;
  c.beginPath();
  c.moveTo(px + 28, py + 8);
  c.lineTo(px + 21, py + 23);
  c.lineTo(px + 34, py + 32);
  if (stage > 0) c.lineTo(px + 26, py + 53);
  if (stage > 0) {
    c.moveTo(px + 21, py + 23);
    c.lineTo(px + 9, py + 29);
    c.moveTo(px + 34, py + 32);
    c.lineTo(px + 48, py + 25);
  }
  if (stage === 2) {
    c.moveTo(px + 34, py + 32);
    c.lineTo(px + 46, py + 45);
    c.lineTo(px + 54, py + 42);
    c.moveTo(px + 21, py + 23);
    c.lineTo(px + 13, py + 13);
    c.lineTo(px + 6, py + 17);
    c.moveTo(px + 26, py + 48);
    c.lineTo(px + 14, py + 54);
  }
  c.stroke();
  c.save();
  c.strokeStyle = theme === 'ice' ? '#b9eafa' : '#ed9141';
  c.globalAlpha = 0.45 + progress * 0.5;
  c.lineWidth = stage === 2 ? 2.5 : 1;
  c.stroke();
  c.restore();
  c.strokeStyle = '#6c7981';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(px + 30, py + 8);
  c.lineTo(px + 23, py + 22);
  c.moveTo(px + 36, py + 34);
  c.lineTo(px + 28, py + 51);
  c.stroke();
  if (stage === 2) {
    for (let i = 0; i < 5; i++) {
      const x = px + 10 + i * 9,
        y = py + 20 + Math.sin(i * 2) * 14;
      box(c, x, y, 3, 2, 1, '#8c8e84');
    }
  }
  c.restore();
  if (stage === 2) {
    // The major split continues down the visible front face.
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(px + 28, py + 47);
    c.lineTo(px + 26, py + 51);
    c.lineTo(px + 27, py + 56);
    c.strokeStyle = '#111d21';
    c.lineWidth = 3;
    c.stroke();
    c.strokeStyle = '#b56b3a';
    c.lineWidth = 1;
    c.stroke();
    c.restore();
  }
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
}
export function fallingStone(c, px, py, cell, age, material = 'floor', theme = 'volcano') {
  if (age >= 0.95) return;
  const wood = material === 'fragile',
    heavy = material === 'solid';
  c.save();
  c.beginPath();
  c.roundRect(px + 6, py + 7, 48, 48, 12);
  c.clip();
  // Four large pieces first: a whole slab breaks apart, then drops in depth.
  for (let i = 0; i < 10; i++) {
    const large = i < 4,
      delay = large ? i * 0.035 : 0.08 + (i - 4) * 0.025;
    if (age < delay) continue;
    const p = Math.min(1, (age - delay) / (0.8 - delay));
    const size = (large ? (heavy ? 25 : wood ? 22 : 21) : 5 + (i % 3) * 2) * (1 - p * 0.7);
    const column = large ? i % 2 : (i - 4) % 3;
    const row = large ? Math.floor(i / 2) : Math.floor((i - 4) / 3);
    const x = px + (large ? 19 : 13) + column * (large ? 22 : 16) + Math.sin(cell + i * 2) * p * 6;
    const y = py + (large ? 17 : 18) + row * (large ? 20 : 14) + 42 * p * p;
    c.save();
    c.translate(x, y);
    c.rotate((i % 2 ? 1 : -1) * p * (large ? 0.9 : 2));
    c.globalAlpha = 1 - Math.max(0, (p - 0.55) / 0.45);
    const color =
      theme === 'ice'
        ? i % 2
          ? '#b6e3ef'
          : '#609fbd'
        : theme === 'desert'
          ? i % 2
            ? '#d3ad73'
            : '#9a7546'
          : wood
            ? i % 2
              ? '#bd8650'
              : '#875735'
            : i % 2
              ? '#596368'
              : '#3b484d';
    // Thick underside and a chipped top face make chunks feel substantial.
    box(
      c,
      -size / 2,
      -size / 2 + size * 0.2,
      size,
      size * 0.82,
      3,
      theme === 'ice' ? '#315f7c' : theme === 'desert' ? '#5b4328' : wood ? '#573b29' : '#222d33',
    );
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-size / 2, -size / 2 + 2);
    c.lineTo(size * 0.3, -size / 2);
    c.lineTo(size / 2, -size * 0.22);
    c.lineTo(size * 0.4, size * 0.3);
    c.lineTo(-size * 0.4, size * 0.38);
    c.closePath();
    c.fill();
    if (large) {
      c.strokeStyle = wood ? '#e1b47d' : '#8b9590';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(-size * 0.3, -size * 0.3);
      c.lineTo(size * 0.2, -size * 0.35);
      c.stroke();
      if (wood) box(c, -size * 0.15, -size * 0.4, size * 0.15, size * 0.65, 1, '#d3a06b');
    }
    c.restore();
  }
  lavaSplash(c, px + 30, py + 46, age - 0.42, 0.8);
  c.restore();
}
export function flame(c, px, py, cell, time, fire, age, width = 15, plasma = false) {
  const look = plasma ? PLASMA : FIRE;
  const x = px + 30,
    y = py + 30,
    pulse = Math.sin(time * 22 + cell * 1.7);
  c.drawImage(look.light, x - 48, y - 48);
  // Connected arms make the blast read as a continuous path, with rounded ends.
  c.fillStyle = look.body;
  c.beginPath();
  c.roundRect(x - 24, y - 22, 48, 44, 13);
  c.fill();
  if (cell % width > 0 && fire.has(cell - 1)) box(c, px - 2, y - 17, 33, 34, 8, look.arm);
  if (cell % width < width - 1 && fire.has(cell + 1)) box(c, x, y - 17, 33, 34, 8, look.arm);
  if (fire.has(cell - width)) box(c, x - 17, py - 2, 34, 33, 8, look.arm);
  if (fire.has(cell + width)) box(c, x - 17, y, 34, 33, 8, look.arm);
  for (let i = 0; i < 3; i++) {
    const fx = x + (i - 1) * 13,
      fy = y + 13 + Math.sin(time * 18 + cell + i) * 3;
    const height = 24 + 7 * Math.sin(time * 16 + cell * 2 + i * 2);
    c.fillStyle = i === 1 ? look.tip : look.tongue;
    c.beginPath();
    c.moveTo(fx - 9, fy);
    c.quadraticCurveTo(fx - 15, fy - 12, fx + 3 + pulse * 3, fy - height);
    c.quadraticCurveTo(fx + 1, fy - 12, fx + 9, fy);
    c.quadraticCurveTo(fx, fy + 6, fx - 9, fy);
    c.fill();
  }
  c.fillStyle = look.core;
  c.beginPath();
  c.ellipse(x, y + 6, 8, 11, 0, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 2; i++) {
    const t = (time * 2 + cell * 0.31 + i * 0.5) % 1;
    c.globalAlpha = 1 - t;
    c.fillStyle = look.spark;
    c.fillRect(x + (i ? 16 : -15) + pulse * 4, y - 10 - t * 29, 2, 4);
  }
  c.globalAlpha = 1;
  // The initial pressure wave is brief; no fullscreen flashes or screen shake.
  if (age < 0.18) {
    c.strokeStyle = look.ring;
    c.lineWidth = 2;
    c.globalAlpha = 1 - age / 0.18;
    c.beginPath();
    c.arc(x, y, 8 + age * 130, 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
  }
}
export function brokenCrate(c, x, y, cell, age, theme = 'volcano') {
  const colors = {
    ice: ['#f4fafb', '#c1dce7', '#ffffff', '#edf9fb70'],
    jungle: ['#aab96a', '#617d43', '#e4dba4', '#b2c28e70'],
    lab: ['#b9d5e3', '#6c86a9', '#dbf8ff', '#a1c8eb70'],
    classic: ['#c8673f', '#7a3d2a', '#f0a27a', '#c8673f70'],
    desert: ['#c27a45', '#7d4a29', '#e39a63', '#d6a66670'],
  }[theme] ?? ['#d3a06b', '#875735', '#e5c593', '#c5aa8670'];
  const t = age / 0.55;
  if (t >= 1) return;
  c.save();
  c.globalAlpha = 1 - t;
  c.strokeStyle = colors[3];
  c.lineWidth = 5;
  c.beginPath();
  c.ellipse(x, y + 13, 12 + t * 21, 5 + t * 8, 0, 0, Math.PI * 2);
  c.stroke();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3 + cell * 0.7,
      distance = 9 + t * (18 + (i % 3) * 5);
    c.save();
    c.translate(
      x + Math.cos(angle) * distance,
      y + Math.sin(angle) * distance - 26 * Math.sin(t * Math.PI),
    );
    c.rotate(angle + t * (i % 2 ? 3 : -3));
    if (theme === 'lab') {
      c.fillStyle = colors[i % 2 ? 0 : 1];
      c.beginPath();
      c.moveTo(-5, 3);
      c.lineTo(0, -7);
      c.lineTo(7, 4);
      c.closePath();
      c.fill();
    } else if (theme === 'ice') {
      c.fillStyle = colors[i % 2 ? 0 : 1];
      c.beginPath();
      c.ellipse(0, 0, 5, i % 2 ? 3 : 4, 0, 0, Math.PI * 2);
      c.fill();
    } else box(c, -5, -3, 10, i % 2 ? 5 : 8, 1, colors[i % 2 ? 0 : 1]);
    c.fillStyle = colors[2];
    c.fillRect(-3, -2, 6, 1);
    c.restore();
  }
  c.restore();
}

export function bomb(c, x, y, color, remaining, fuse, age, time) {
  const pop = Math.min(1, age / 0.18);
  const scale = pop < 1 ? 0.55 + 0.45 * pop + Math.sin(pop * Math.PI) * 0.16 : 1;
  c.save();
  c.translate(x, y);
  c.fillStyle = '#07121a66';
  c.beginPath();
  c.ellipse(0, 16, 16, 5, 0, 0, Math.PI * 2);
  c.fill();
  c.scale(scale, scale);
  box(c, 3, -20, 8, 9, 2, '#697680');
  c.strokeStyle = '#cba272';
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(7, -20);
  c.quadraticCurveTo(5, -28, 13, -27);
  c.stroke();
  const spark = 1 + Math.sin(time * 32) * 0.3;
  c.fillStyle = '#ffc46b';
  c.beginPath();
  c.arc(13, -27, 3 * spark, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#26313c';
  c.beginPath();
  c.arc(0, 0, 17, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#101820';
  c.lineWidth = 2;
  c.stroke();
  c.strokeStyle = '#788792';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(-2, -2, 11, 3.6, 4.5);
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * remaining) / fuse);
  c.stroke();
  c.fillStyle = '#fff0d4';
  c.font = 'bold 11px system-ui';
  c.textAlign = 'center';
  c.fillText(remaining.toFixed(1), 0, 4);
  c.restore();
}
