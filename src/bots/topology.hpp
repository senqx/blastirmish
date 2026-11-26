#pragma once
#include <array>
#include <cmath>
namespace skirmish {
// Sparse feed-forward inference. Fixed limits bound cost, not evolved topology.
struct BotTopology {
  static constexpr int BaseInputs = 24, Cells = 195, Channels = 9;
  static constexpr int LegacyInputs = BaseInputs + Cells * Channels + 4 * 7;
  static constexpr int Inputs = LegacyInputs + 4 * 8, Outputs = 5;
  static constexpr int Hidden = 24, MaxEdges = 64;
  struct Edge {
    int source = 0;
    float weight = 0;
  };
  struct Node {
    bool active = false;
    float bias = 0;
    int count = 0;
    std::array<Edge, MaxEdges> edges{};
  };
  bool directControls = false;
  std::array<Node, Hidden + Outputs> nodes{};
  int neurons() const {
    int n = 0;
    for (int i = 0; i < Hidden; ++i)
      n += nodes[i].active;
    return n;
  }
  int connections() const {
    int n = 0;
    for (const auto &node : nodes)
      if (node.active)
        n += node.count;
    return n;
  }
  bool valid() const {
    for (int n = 0; n < Hidden + Outputs; ++n) {
      const auto &node = nodes[n];
      if (node.count < 0 || node.count > MaxEdges || !std::isfinite(node.bias) ||
          std::abs(node.bias) > 100)
        return false;
      for (int e = 0; e < node.count; ++e) {
        const auto &edge = node.edges[e];
        if (edge.source < 0 || edge.source >= Inputs + (n < Hidden ? n : Hidden) ||
            !std::isfinite(edge.weight) || std::abs(edge.weight) > 100)
          return false;
      }
    }
    return true;
  }
  std::array<float, Outputs> evaluate(const std::array<float, 24> &base,
                                      const float *context) const {
    std::array<float, Hidden + Outputs> values{};
    for (int n = 0; n < Hidden + Outputs; ++n) {
      const auto &node = nodes[n];
      if (!node.active)
        continue;
      float sum = node.bias;
      for (int e = 0; e < node.count; ++e) {
        const auto &edge = node.edges[e];
        const float x = edge.source < 24       ? base[edge.source]
                        : edge.source < Inputs ? (context ? context[edge.source] : 0)
                                               : values[edge.source - Inputs];
        sum += edge.weight * x;
      }
      values[n] = n < Hidden ? std::tanh(sum) : sum;
    }
    return {values[Hidden], values[Hidden + 1], values[Hidden + 2], values[Hidden + 3],
            values[Hidden + 4]};
  }
};
} // namespace skirmish
