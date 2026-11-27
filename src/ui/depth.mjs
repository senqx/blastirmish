// Ground depth is independent of sprite height and temporary animation offsets.
// Stable ties preserve the order within a row; southern objects paint last.
export function paintScene(commands) {
  commands.sort((a, b) => a.depth - b.depth);
  for (const command of commands) command.paint();
}

// One connected outline around the cells for which `has(x, y)` is true, with
// rounded outer and inner corners, lifted by `lift` pixels. Used for liquids
// and snow that cover whole tiles.
export function cellsPath(has, radius = 18, lift = 0, rows = null) {
  const path = new Path2D();
  for (let y = 0; y < 13; y++) {
    if (rows && !rows.includes(y)) continue;
    for (let x = 0; x < 15; x++) {
      const px = x * 60,
        py = y * 60 - lift;
      const n = has(x, y - 1),
        e = has(x + 1, y),
        s = has(x, y + 1),
        w = has(x - 1, y);
      if (has(x, y)) {
        const tl = !n && !w ? radius : 0,
          tr = !n && !e ? radius : 0,
          br = !s && !e ? radius : 0,
          bl = !s && !w ? radius : 0;
        path.moveTo(px + tl, py);
        path.lineTo(px + 60 - tr, py);
        path.quadraticCurveTo(px + 60, py, px + 60, py + tr);
        path.lineTo(px + 60, py + 60 - br);
        path.quadraticCurveTo(px + 60, py + 60, px + 60 - br, py + 60);
        path.lineTo(px + bl, py + 60);
        path.quadraticCurveTo(px, py + 60, px, py + 60 - bl);
        path.lineTo(px, py + tl);
        path.quadraticCurveTo(px, py, px + tl, py);
        path.closePath();
      } else
        for (const [active, cx, cy, dx, dy] of [
          [n && w, px, py, 1, 1],
          [n && e, px + 60, py, -1, 1],
          [s && e, px + 60, py + 60, -1, -1],
          [s && w, px, py + 60, 1, -1],
        ])
          if (active) {
            path.moveTo(cx, cy);
            path.lineTo(cx + dx * radius, cy);
            path.quadraticCurveTo(cx, cy, cx, cy + dy * radius);
            path.closePath();
          }
    }
  }
  return path;
}
