#pragma once
#include "arena.hpp"
#include <array>
#include <memory>
#include <optional>
#include <set>
#include <stdexcept>
#include <string>
#include <json.hpp>

namespace blastirmish::lan {
using Json = nlohmann::json;
struct Failure : std::runtime_error {
  int status;
  Failure(int code, const std::string &message) : std::runtime_error(message), status(code) {}
};
class Room {
public:
  explicit Room(bool fixedSeed) : deterministic(fixedSeed) {}
  Json request(const std::string &action, const std::string &token, const Json &data, double now);
  Json snapshot(double now) const;
  /*! Only joinable lobbies have a discovery listing. */
  Json lobbyListing() const;
  std::optional<int> seatForToken(const std::string& token) const;
  void advance(double now, double elapsed);
  bool running() const { return bool(arena); }

private:
  struct Client {
    std::string token;
    double seen = 0, moved = 0;
    long long sequence = 0, bombSequence = 0;
    Json pollRoom;
    unsigned pollFrame = 0;
    int ms = -1;
    bool away = false, moving = false;
  };
  std::array<Client, 4> clients{};
  std::array<Json, 4> slots{};
  std::array<int, 4> chairs{0, 1, 2, 3};
  std::set<int> votes, departed;
  Json swap, reason, state;
  std::unique_ptr<skirmish::Arena> arena;
  bool deterministic, paused = false;
  std::string phase = "lobby", mode = "ffa";
  int leader = -1, revision = 0, theme = 4, layout = 0, skill = 60;
  double starts = 0, frozenCountdown = 0, resultAt = -1, voteEnd = -1;
  int occupiedSeats() const;
  Json join(const Json& data, double now);
  void refresh();
  void leave(int seat);
  void endVote(const std::string &next, Json why = nullptr);
  void configure(const Json &data);
  void changeChair(int seat, const Json &data);
  void start(const Json &data, double now);
};
Json frame(const Json &before, const Json &now, unsigned sequence);
} // namespace blastirmish::lan
