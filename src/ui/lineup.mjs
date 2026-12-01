export const occupied = slot => slot.kind === 'host' || slot.kind === 'bot' || slot.connected;

export function lobbyConfig(slots, mode, theme) {
  const active = slots.map(occupied);
  const count = active.filter(Boolean).length;
  if (count < 2) return { error: 'Add a bot to start. A match needs at least two participants.' };
  if (
    mode === 'teams' &&
    (count !== 4 || slots.filter((s, i) => active[i] && s.team === 0).length !== 2)
  )
    return { error: 'Teams need four participants: two on each side.' };
  const mask = test => slots.reduce((m, s, i) => m | (test(s, i) ? 1 << i : 0), 0);
  return {
    theme,
    activeMask: mask((s, i) => active[i]),
    botMask: mask(s => s.kind === 'bot'),
    teamMask: mode === 'teams' ? mask(s => s.team === 1) : -1,
  };
}

// Player IDs never move: input ownership, crown, colors and scores survive a seat swap.
export const initialChairs = () => [0, 1, 2, 3];
export const chairTeam = chair => Number(chair === 1 || chair === 2);
export function exchangeChairs(chairs, slots, a, b) {
  [chairs[a], chairs[b]] = [chairs[b], chairs[a]];
  for (const id of [a, b]) if (slots[id]) slots[id].team = chairTeam(chairs[id]);
}
