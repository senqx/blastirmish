import createEngine from './skirmish.mjs';
const wasm = await createEngine();
const snapshotSince = revision => JSON.parse(wasm.UTF8ToString(wasm._game_state(revision)));
export const readState = () => snapshotSince(-1);
const initial = readState();
export const WIDTH = initial.grid[0].length,
  HEIGHT = initial.grid.length;
export const key = (x, y) => y * WIDTH + x;
const TILE_CODES = { floor: 0, solid: 1, fragile: 2, void: 3 };
// Presentation reads snapshots; all gameplay decisions are owned by C++.
export const RULES = initial.rules;
export class Arena {
  constructor(map = -1, skill = 60, config = null) {
    if (config?.sandbox) {
      if (!wasm._game_sandbox(config.theme, map)) throw new Error('Unknown sandbox arena.');
    } else if (config) {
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
    const snapshot = snapshotSince(this.terrainRevision ?? -1);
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
    if (ok) this.sync();
    return !!ok;
  }
  tick(dt) {
    wasm._game_tick(dt);
    this.sync();
  }
  // Sandbox tools; the engine ignores them outside a sandbox.
  setTile(x, y, tile) {
    const ok = wasm._game_set_tile(x, y, TILE_CODES[tile]);
    this.sync();
    return !!ok;
  }
  adjustPower(id, kind, delta) {
    wasm._game_adjust_power(id, kind, delta);
    this.sync();
  }
  setBot(id, present) {
    wasm._game_set_bot(id, Number(present));
    this.sync();
  }
  setInvincible(id, on) {
    wasm._game_set_invincible(id, Number(on));
    this.sync();
  }
  jumpTo(time) {
    wasm._game_jump_to(time);
    this.sync();
  }
  restart() {
    wasm._game_restart();
    this.sync();
  }
  disconnectPlayer(id) {
    wasm._game_out(id);
  }
  resetRound() {
    wasm._game_next();
    this.sync();
  }
}
