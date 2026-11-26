import createEngine from './skirmish.mjs';
const wasm = await createEngine();
// Optional offline export: no training code or dependencies enter the game.
try {
  const response = await fetch(new URL('../models/trained.json', import.meta.url), {
    cache: 'no-store',
  });
  if (response.ok) {
    const model = await response.json();
    if (
      model.accepted &&
      model.version === 1 &&
      model.weights?.length === 3 &&
      model.weights.every(
        w => w.length === 482 && w.every(x => Number.isFinite(x) && Math.abs(x) <= 100),
      )
    ) {
      for (let level = 0; level < 3; ++level) {
        const pointer = wasm._malloc(482 * 4);
        if (!pointer) break;
        try {
          model.weights[level].forEach((w, i) => wasm.setValue(pointer + i * 4, w, 'float'));
          wasm._game_load_policy(level, model.version, pointer, 482);
        } finally {
          wasm._free(pointer);
        }
      }
    }
  }
} catch {
  /* A missing or incompatible export leaves the rule bots available. */
}
export const readState = () => JSON.parse(wasm.UTF8ToString(wasm._game_state()));
const initial = readState();
export const WIDTH = initial.grid[0].length,
  HEIGHT = initial.grid.length;
export const key = (x, y) => y * WIDTH + x;
// Presentation reads snapshots; all gameplay decisions are owned by C++.
export const RULES = initial.rules;
export class Arena {
  constructor(map = -1, difficulty = 1, config = null) {
    if (config) {
      if (
        !wasm._game_configure_match(
          config.theme,
          map,
          difficulty,
          config.activeMask,
          config.botMask,
          config.teamMask,
          Number(!!config.gemTrial),
        )
      )
        throw new Error('A match needs at least two participants; teams need two per side.');
    } else wasm._game_select_map(map, difficulty);
    this.sync();
  }
  sync() {
    const snapshot = readState();
    Object.assign(this, snapshot);
    this.fire = new Map(snapshot.fire);
  }
  tile(x, y) {
    return this.grid[y]?.[x] ?? 'solid';
  }
  move(id, dx, dy) {
    return !!wasm._game_move(id, dx, dy);
  }
  place(id) {
    const ok = wasm._game_place(id);
    this.sync();
    return !!ok;
  }
  tick(dt) {
    wasm._game_tick(dt);
    this.sync();
  }
  resetRound() {
    wasm._game_next();
    this.sync();
  }
}
