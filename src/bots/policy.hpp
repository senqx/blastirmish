#pragma once
#include "topology.hpp"
#include <array>
#include <cmath>
#include <memory>
namespace skirmish {
// Runtime inference only. Evolution, file I/O, and evaluation live in tools/.
struct BotPolicy {
  static constexpr int Version = 1, Inputs = 24, Hidden = 16, Outputs = 2;
  static constexpr int Weights = Hidden * (Inputs + 1) + Outputs * (Hidden + Inputs + 1);
  using Observation = std::array<float, Inputs>;
  std::array<float, Weights> weights{};
  std::shared_ptr<BotTopology> topology{};
  bool valid() const {
    if (topology && !topology->valid())
      return false;
    for (float w : weights)
      if (!std::isfinite(w) || std::abs(w) > 100)
        return false;
    return true;
  }
  std::array<float, Outputs> evaluate(const Observation &input,
                                      const float *context = nullptr) const {
    if (topology) {
      auto result = topology->evaluate(input, context);
      return {result[0], result[1]};
    }
    std::array<float, Hidden> hidden{};
    int at = 0;
    for (auto &h : hidden) {
      float sum = weights[at++];
      for (float x : input)
        sum += x * weights[at++];
      h = std::tanh(sum);
    }
    std::array<float, Outputs> result{};
    for (auto &y : result) {
      y = weights[at++];
      for (float h : hidden)
        y += h * weights[at++];
      // Residual input connections support a stable rule-derived starting
      // policy.
      for (float x : input)
        y += x * weights[at++];
    }
    return result;
  }
};
} // namespace skirmish
