// Ground depth is independent of sprite height and temporary animation offsets.
// Stable ties preserve the order within a row; southern objects paint last.
export function paintScene(commands) {
  commands.sort((a, b) => a.depth - b.depth);
  for (const command of commands) command.paint();
}
