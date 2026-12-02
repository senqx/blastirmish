#pragma once
#include "arena.hpp"
#include <algorithm>
#include <cmath>
// Grid geometry shared by the engine's translation units.
namespace skirmish {
inline constexpr int dx[] = {0, 1, 0, -1}, dy[] = {-1, 0, 1, 0};
inline int cell(int x, int y) {
  return y * Width + x;
}
inline constexpr double Radius = .26;
inline int tileCoordinate(double position) {
  return int(std::floor(position + .5));
}
inline bool overlapsTile(double x, double y, int tx, int ty) {
  const double nearestX = std::clamp(x, tx - .5, tx + .5);
  const double nearestY = std::clamp(y, ty - .5, ty + .5);
  const double xGap = x - nearestX, yGap = y - nearestY;
  return xGap * xGap + yGap * yGap < (Radius - 1e-9) * (Radius - 1e-9);
}
} // namespace skirmish
