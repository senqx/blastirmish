// Sandbox tools: upgrades, hazard timing, map editing and bots for one human
// player. The C++ engine applies every change; this module only drives it.
import { RULES } from './engine/bridge.mjs';
const el = id => document.getElementById(id);
const SAVE_KEY = 'blastirmish.sandbox';

export function installSandbox({ getGame, humanId, tileAt }) {
  let editing = false,
    brush = 'floor',
    painting = false;
  const note = text => (el('sandboxNote').textContent = text);
  const saveKey = game => `${SAVE_KEY}.${game.arena}.${game.layout}`;

  let lastTools = '';
  function render() {
    const game = getGame();
    if (!game?.sandbox) return;
    const you = game.players[humanId()];
    const bots = game.players.filter(p => p.id !== humanId() && p.active).length;
    const tools = [you.speed, you.range, you.capacity, bots, you.invincible, editing, brush].join(
      ':',
    );
    if (tools === lastTools) return;
    lastTools = tools;
    const speed = Math.ceil(Math.max(0, you.speed - 6.25) - 1e-9) + 1;
    const levels = [
      [speed, 5],
      [you.range - 1, 5],
      [you.capacity, 3],
    ];
    document.querySelectorAll('[data-power]').forEach(row => {
      const [level, max] = levels[Number(row.dataset.power)];
      row.querySelector('output').textContent = `${level} / ${max}`;
      row.querySelector('[data-step="-1"]').disabled = level <= 1;
      row.querySelector('[data-step="1"]').disabled = level >= max;
    });
    el('sandboxBots').querySelector('output').textContent = bots;
    el('sandboxBots').querySelector('[data-step="-1"]').disabled = bots === 0;
    el('sandboxBots').querySelector('[data-step="1"]').disabled = bots === 3;
    el('invincible').checked = you.invincible;
    el('editMap').setAttribute('aria-pressed', String(editing));
    el('editMap').textContent = editing ? 'Done editing' : 'Edit map';
    el('brushes').hidden = !editing;
    document
      .querySelectorAll('[data-brush]')
      .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.brush === brush)));
  }

  document.querySelectorAll('[data-power]').forEach(row =>
    row.querySelectorAll('[data-step]').forEach(
      b =>
        (b.onclick = () => {
          getGame().adjustPower(humanId(), Number(row.dataset.power), Number(b.dataset.step));
          render();
        }),
    ),
  );
  el('sandboxBots')
    .querySelectorAll('[data-step]')
    .forEach(
      b =>
        (b.onclick = () => {
          const game = getGame();
          const seats = game.players.filter(p => p.id !== humanId());
          const seat =
            Number(b.dataset.step) > 0
              ? seats.find(p => !p.active)
              : seats.filter(p => p.active).at(-1);
          if (seat) game.setBot(seat.id, Number(b.dataset.step) > 0);
          render();
        }),
    );
  el('invincible').onchange = () => getGame().setInvincible(humanId(), el('invincible').checked);
  el('hazardSoon').onclick = () => {
    getGame().jumpTo(RULES.hazardStart - 10);
    note('The hazard starts in 10 seconds.');
  };
  el('hazardNow').onclick = () => {
    getGame().jumpTo(RULES.hazardStart);
    note('The hazard has started.');
  };
  el('sandboxRestart').onclick = () => {
    getGame().restart();
    note('Fresh round: random crates, starting upgrades.');
    render();
  };

  // Map editing pauses the round; click or drag on the arena to paint.
  el('editMap').onclick = () => {
    editing = !editing;
    note(editing ? 'Paused. Click or drag on the arena to paint tiles.' : '');
    render();
  };
  document.querySelectorAll('[data-brush]').forEach(
    b =>
      (b.onclick = () => {
        brush = b.dataset.brush;
        render();
      }),
  );
  const paint = e => {
    const tile = tileAt(e.clientX, e.clientY);
    if (tile && getGame().tile(...tile) !== brush) getGame().setTile(...tile, brush);
  };
  const canvas = document.querySelector('.board-frame canvas');
  canvas.addEventListener('pointerdown', e => {
    if (!editing) return;
    painting = true;
    canvas.setPointerCapture(e.pointerId);
    paint(e);
  });
  canvas.addEventListener('pointermove', e => painting && paint(e));
  canvas.addEventListener('pointerup', () => (painting = false));
  canvas.addEventListener('pointercancel', () => (painting = false));

  // Clearing keeps the arena's outer ring; every inner block becomes floor.
  el('clearArena').onclick = () => {
    const game = getGame();
    const open = (x, y) => game.grid[y]?.[x] !== undefined && game.tile(x, y) !== 'void';
    game.grid.forEach((row, y) =>
      row.forEach((tile, x) => {
        const rim = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => !open(x + dx, y + dy));
        if (!rim && (tile === 'solid' || tile === 'fragile')) game.setTile(x, y, 'floor');
      }),
    );
    note('Blocks cleared. Edit the map to build your own.');
  };
  el('saveArena').onclick = () => {
    const game = getGame();
    try {
      if (game.grid.some(row => row.includes('hazard')))
        return note('Restart the round before saving a collapsed arena.');
      localStorage.setItem(saveKey(game), JSON.stringify(game.grid));
      note('Saved on this device for this arena and layout.');
    } catch {
      note('This browser cannot save maps.');
    }
  };
  el('loadArena').onclick = () => {
    const game = getGame();
    let grid = null;
    try {
      grid = JSON.parse(localStorage.getItem(saveKey(game)));
    } catch {}
    if (grid === null) return note('No saved map for this arena and layout yet.');
    if (
      !Array.isArray(grid) ||
      grid.length !== game.grid.length ||
      !grid.every(
        (row, y) =>
          Array.isArray(row) &&
          row.length === game.grid[y].length &&
          row.every(t => ['floor', 'fragile', 'solid', 'void'].includes(t)),
      )
    )
      return note('Cannot load this saved map. The current arena is unchanged.');
    grid.forEach((row, y) =>
      row.forEach((tile, x) => tile !== game.tile(x, y) && game.setTile(x, y, tile)),
    );
    note('Saved map loaded.');
  };
  el('sandboxToggle').onclick = () => {
    const open = el('sandboxBody').hidden;
    el('sandboxBody').hidden = !open;
    el('sandboxToggle').setAttribute('aria-expanded', String(open));
  };

  return {
    get editing() {
      return editing;
    },
    show(on) {
      el('sandboxPanel').hidden = !on;
      document.body.classList.toggle('sandbox', on);
      editing = painting = false;
      note('');
      // Phones start with the tools folded so the arena stays visible.
      const compact = matchMedia(
        '(max-width: 800px), (orientation: landscape) and (max-height: 600px)',
      ).matches;
      el('sandboxBody').hidden = on && compact;
      el('sandboxToggle').setAttribute('aria-expanded', String(!(on && compact)));
      render();
    },
    render,
  };
}
