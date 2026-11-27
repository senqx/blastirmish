import createEngine from './skirmish.mjs';
const wasm = await createEngine();
export const readState = () => JSON.parse(wasm.UTF8ToString(wasm._game_state()));
const initial = readState();
export const WIDTH = initial.grid[0].length,
  HEIGHT = initial.grid.length;
export const key = (x, y) => y * WIDTH + x;
// Presentation reads snapshots; all gameplay decisions are owned by C++.
export const RULES = initial.rules;
export class Arena {
  constructor(map = -1, skill = 60, config = null) {
    if (config) {
      if (
        !wasm._game_configure_match(
          config.theme,
          map,
          skill,
          config.activeMask,
          config.botMask,
          config.teamMask,
          Number(!!config.gemTrial),
        )
      )
        throw new Error('A match needs at least two participants; teams need two per side.');
    } else wasm._game_select_map(map, skill);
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
