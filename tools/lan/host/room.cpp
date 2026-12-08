#include "room.hpp"
#include <algorithm>
#include <cmath>
#include <iomanip>
#include <random>
#include <sstream>
#include <vector>
#include <utility>

namespace blastirmish::lan {
static void require(bool ok, const char *why) {
  if (!ok)
    throw Failure(400, why);
}
static int integer(const Json &data, const char *key, int fallback, int low, int high) {
  if (!data.contains(key))
    return fallback;
  const auto &v = data.at(key);
  require(v.is_number_integer() && v >= low && v <= high, "Invalid integer option.");
  return v.get<int>();
}
static double hundredths(double seconds) {
  return std::nearbyint(std::max(0., seconds) * 100) / 100;
}
static std::string token() {
  std::random_device random;
  std::ostringstream out;
  for (int i = 0; i < 6; ++i)
    out << std::hex << std::setw(8) << std::setfill('0') << random();
  return out.str();
}
static int chairTeam(int chair) {
  return chair == 1 || chair == 2;
}

std::optional<int> Room::seatForToken(const std::string& token) const {
  if (!token.empty()) {
    for (int seat = 0; seat < static_cast<int>(clients.size()); ++seat) {
      if (clients[seat].token == token) {
        return seat;
      }
    }
  }

  return std::nullopt;
}

int Room::occupiedSeats() const {
  return std::count_if(slots.begin(), slots.end(), [](const Json& slot) { return !slot.is_null(); });
}

Json Room::lobbyListing() const {
  if (phase != "lobby" || leader < 0) {
    return nullptr;
  }

  const int players = occupiedSeats();
  if (players == static_cast<int>(slots.size())) {
    return nullptr;
  }

  return Json{
      {"players", players},
      {"mode", mode},
      {"name", slots[leader].at("name").get<std::string>() + "'s lobby"}
  };
}

void Room::refresh() {
  state = arena ? Json::parse(arena->json()) : Json(nullptr);
}
Json Room::snapshot(double now) const {
  Json links = Json::array();
  for (int i = 0; i < 4; ++i) {
    const auto &c = clients[i];
    if (c.token.empty())
      links.push_back(phase == "game" && departed.count(i) ? Json("Left") : Json(nullptr));
    else
      links.push_back(now - c.seen > 8   ? "Disconnected"
                      : c.away           ? "Away"
                      : now - c.seen > 4 ? "Reconnecting"
                      : c.ms >= 0        ? std::to_string(c.ms) + " ms"
                                         : "Measuring");
  }
  Json rematch = nullptr;
  if (voteEnd >= 0)
    rematch = {{"yes", votes}, {"left", std::max(0., std::ceil(voteEnd - now))}};
  return {{"leader", leader < 0 ? Json(nullptr) : Json(leader)},
          {"phase", phase},
          {"slots", slots},
          {"chairs", chairs},
          {"swap", swap},
          {"mode", mode},
          {"theme", theme},
          {"layout", layout},
          {"skill", skill},
          {"state", state},
          {"paused", paused},
          {"countdown", hundredths(paused ? frozenCountdown : starts - now)},
          {"nextRoundIn", resultAt < 0 ? 0 : hundredths(resultAt + 3 - now)},
          {"revision", revision},
          {"links", links},
          {"rematch", rematch},
          {"closeReason", reason}};
}
void Room::endVote(const std::string &next, Json why) {
  phase = next;
  reason = why;
  votes.clear();
  voteEnd = resultAt = -1;
  state = nullptr;
  paused = false;
  ++revision;
}
void Room::leave(int seat) {
  if (phase == "game") {
    departed.insert(seat);
    if (arena->result.matchOver && arena->ended)
      endVote("closed", slots[seat].at("name").get<std::string>() + " left the rematch.");
    else {
      arena->disconnectPlayer(seat);
      refresh();
    }
  }
  slots[seat] = nullptr;
  clients[seat] = {};
  swap = nullptr;
  if (leader == seat) {
    leader = -1;
    for (int i = 0; i < 4; ++i)
      if (!clients[i].token.empty()) {
        leader = i;
        break;
      }
  }
  if (leader < 0) {
    arena.reset();
    phase = "lobby";
    slots = {};
    state = nullptr;
    chairs = {0, 1, 2, 3};
    mode = "ffa";
    paused = false;
    reason = nullptr;
  }
  ++revision;
}
void Room::advance(double now, double elapsed) {
  bool abandoned = true;
  for (const auto &c : clients)
    if (!c.token.empty() && now - c.seen <= 90)
      abandoned = false;
  for (int i = 0; i < 4; ++i) {
    auto &c = clients[i];
    if (c.token.empty())
      continue;
    if (phase == "game" && c.moving && now - c.moved > .55) {
      arena->move(i, 0, 0);
      c.moving = false;
      refresh();
    }
    if (now - c.seen > 90 && (phase != "game" || abandoned))
      leave(i);
  }
  if (phase != "game")
    return;
  if (!paused && now >= starts && !arena->ended) {
    arena->tick(std::min(.1, elapsed));
    refresh();
  }
  if (!arena->ended)
    return;
  if (arena->result.matchOver) {
    if (voteEnd < 0)
      voteEnd = now + 22;
    else if (now >= voteEnd)
      endVote("closed", "Rematch timed out.");
    return;
  }
  if (resultAt < 0)
    resultAt = now;
  else if (paused)
    resultAt += elapsed;
  else if (now >= resultAt + 3) {
    if (occupiedSeats() >= (mode == "teams" ? 4 : 2)) {
      arena->resetRound();
      refresh();
      starts = now + 3;
    } else
      phase = "lobby";
    resultAt = -1;
    ++revision;
  }
}
void Room::configure(const Json &data) {
  require(phase == "lobby", "Match already started.");
  const auto &requested = data.at("slots");
  require(requested.is_array() && requested.size() == 4, "Four slots are required.");
  auto newMode = data.value("mode", std::string("ffa"));
  require(newMode == "ffa" || newMode == "teams", "Invalid mode.");
  auto nextChairs = chairs;
  if (data.contains("chairs") && std::count_if(clients.begin(), clients.end(), [](const Client &c) {
                                   return !c.token.empty();
                                 }) == 1) {
    auto candidate = data["chairs"].get<std::vector<int>>();
    if (candidate.size() == 4 &&
        std::set<int>(candidate.begin(), candidate.end()) == std::set<int>{0, 1, 2, 3})
      std::copy(candidate.begin(), candidate.end(), nextChairs.begin());
  }
  auto updated = slots;
  for (int i = 0; i < 4; ++i) {
    require(requested[i].is_object(), "Invalid slot.");
    integer(requested[i], "team", 0, 0, 1);
    const int team = chairTeam(nextChairs[i]);
    if (!clients[i].token.empty())
      updated[i]["team"] = team;
    else if (requested[i].value("kind", std::string()) == "bot")
      updated[i] = {{"kind", "bot"}, {"name", "Bot " + std::to_string(i)}, {"team", team}};
    else
      updated[i] = nullptr;
  }
  const int t = integer(data, "theme", theme, 0, 5), l = integer(data, "layout", layout, 0, 1),
            s = integer(data, "skill", skill, 0, 110);
  mode = newMode;
  slots = updated;
  chairs = nextChairs;
  theme = t;
  layout = l;
  skill = s;
  swap = nullptr;
  ++revision;
}
void Room::changeChair(int seat, const Json &data) {
  require(phase == "lobby" && mode == "teams" && data.at("revision") == revision,
          "The lineup changed.");
  const std::string action = data.at("action");
  int target = -1;
  if (action == "choose") {
    target = integer(data, "target", -1, 0, 3);
    require(swap.is_null() && target >= 0 && target != seat, "Seat unavailable.");
    if (!clients[target].token.empty()) {
      require(slots[target]["team"] != slots[seat]["team"], "Choose an opponent.");
      swap = {{"from", seat}, {"to", target}};
      ++revision;
      return;
    }
  } else {
    require(!swap.is_null() &&
                ((swap["to"] == seat && (action == "accept" || action == "decline")) ||
                 (swap["from"] == seat && action == "cancel")),
            "Invalid seat request.");
    target = swap["from"];
    swap = nullptr;
    if (action != "accept") {
      ++revision;
      return;
    }
  }
  std::swap(chairs[target], chairs[seat]);
  for (int i : {target, seat})
    if (!slots[i].is_null())
      slots[i]["team"] = chairTeam(chairs[i]);
  ++revision;
}
void Room::start(const Json &data, double now) {
  require(phase == "lobby", "Match already running.");
  int humans = 0, active = 0, bots = 0, teams = 0;
  for (int i = 0; i < 4; ++i)
    if (!slots[i].is_null()) {
      active |= 1 << i;
      if (clients[i].token.empty())
        bots |= 1 << i;
      else
        ++humans;
      if (slots[i]["team"] == 1)
        teams |= 1 << i;
    }
  require(humans >= 2, "At least two humans are required.");
  int t = integer(data, "theme", 0, 0, 5), l = integer(data, "layout", 0, 0, 1),
      s = integer(data, "skill", skill, 0, 110);
  auto candidate =
      std::make_unique<skirmish::Arena>(deterministic ? 7823u : std::random_device{}(), l, s);
  require(candidate->configureMatch(t, active, bots, mode == "teams" ? teams : -1),
          "Invalid match configuration.");
  candidate->gemTrial = data.value("gemTrial", false);
  arena = std::move(candidate);
  refresh();
  theme = t;
  layout = l;
  skill = s;
  swap = nullptr;
  departed.clear();
  phase = "game";
  paused = false;
  starts = now + 3;
  resultAt = -1;
  ++revision;
}
Json Room::join(const Json& data, double now) {
  std::string name = data.value("nickname", std::string());
  auto first = name.find_first_not_of(" \t\r\n"), last = name.find_last_not_of(" \t\r\n");
  require(first != std::string::npos, "Enter a nickname.");
  name = name.substr(first, last - first + 1);
  auto utf8Prefix = [](const std::string &s, int count) {
    size_t n = 0;
    for (; n < s.size(); ++n) {
      if ((static_cast<unsigned char>(s[n]) & 0xc0) != 0x80 && count-- == 0) {
        break;
      }
    }

    return s.substr(0, n);
  };
  name = utf8Prefix(name, 20);
  std::string intent = data.value("intent", std::string());
  require((intent != "join" || leader >= 0) && (intent != "create" || leader < 0) &&
              phase == "lobby",
          "Lobby unavailable.");
  int seat = 0;
  while (seat < 4 && !slots[seat].is_null()) {
    ++seat;
  }
  require(seat < 4, "Room full.");
  auto lower = [](std::string s) {
    for (char& r_c : s) {
      if (r_c >= 'A' && r_c <= 'Z') {
        r_c += 32;
      }
    }

    return s;
  };
  std::set<std::string> names = {"bot 1", "bot 2", "bot 3"};
  for (const auto& slot : slots) {
    if (!slot.is_null()) {
      names.insert(lower(slot.at("name")));
    }
  }

  const auto original = name;
  for (int n = 2; names.count(lower(name)); ++n) {
    auto suffix = " " + std::to_string(n);
    name = utf8Prefix(original, 20 - int(suffix.size())) + suffix;
  }
  auto& r_client = clients[seat];
  r_client.token = token();
  r_client.seen = now;
  slots[seat] = {
      {"kind", "human"}, {"name", name}, {"team", chairTeam(chairs[seat])}};
  if (leader < 0) {
    leader = seat;
  }

  ++revision;
  return {{"seat", seat},
          {"token", r_client.token},
          {"poll", data.value("poll", false)},
          {"room", snapshot(now)}};
}

Json Room::request(const std::string& action, const std::string& key, const Json& data, double now) {
  if (action == "join") {
    return join(data, now);
  }

  const auto clientSeat = seatForToken(key);
  if (!clientSeat.has_value()) {
    throw Failure(401, "Join the lobby first.");
  }

  const int seat = *clientSeat;
  auto &c = clients[seat];
  c.seen = now;
  if (action == "leave")
    leave(seat);
  else if (action == "state" || action == "ping") {
    if (data.contains("away") && data["away"].is_boolean())
      c.away = data["away"];
    if (data.contains("ms") && data["ms"].is_number_integer() && data["ms"] >= 0 &&
        data["ms"] <= 9999)
      c.ms = data["ms"];
    if (action == "state" && data.contains("ack")) {
      auto current = snapshot(now);
      const auto &ack = data.at("ack");
      const bool matched = ack.is_number_integer() && ack == c.pollFrame && !c.pollRoom.is_null();
      const unsigned next = c.pollFrame + 1;
      auto packet = matched ? frame(c.pollRoom, current, next)
                            : Json{{"frame", next}, {"room", current}};
      if (packet.is_null())
        return {{"base", c.pollFrame}, {"frame", c.pollFrame}};
      c.pollRoom = std::move(current);
      c.pollFrame = next;
      return packet;
    }
    if (action == "ping" && data.contains("away"))
      return Json::object();
  } else if (action == "chairs")
    changeChair(seat, data);
  else if (action == "input") {
    if (phase == "game" && !paused) {
      int x = integer(data, "x", 0, -1, 1), y = integer(data, "y", 0, -1, 1);
      if (data.contains("round") && data["round"] != arena->round)
        return Json::object();
      require(!data.contains("seq") || data.at("seq").is_number_integer(), "Invalid input sequence.");
      auto seq = data.value("seq", c.sequence + 1);
      require(seq > 0 && seq < (1LL << 53), "Invalid input sequence.");
      if (seq > c.sequence) {
        arena->move(seat, x, y);
        c.sequence = seq;
        c.moved = now;
        c.moving = x || y;
      }
      if (data.value("bomb", false) && seq > c.bombSequence && now >= starts) {
        arena->place(seat);
        c.bombSequence = seq;
      }
      refresh();
    }
    if (data.contains("seq"))
      return Json::object();
  } else if (action == "rematch") {
    require(phase == "game" && arena->ended && arena->result.matchOver, "Rematch unavailable.");
    advance(now, 0);
    require(voteEnd >= 0, "Rematch unavailable.");
    votes.insert(seat);
    bool all = true;
    for (int i = 0; i < 4; ++i)
      if (!clients[i].token.empty() && !votes.count(i))
        all = false;
    if (all)
      endVote("lobby");
    else
      ++revision;
  } else {
    require(seat == leader, "Only the leader can change the match.");
    if (action == "configure")
      configure(data);
    else if (action == "start")
      start(data, now);
    else if (action == "pause") {
      bool next = data.value("paused", false);
      if (next && !paused)
        frozenCountdown = std::max(0., starts - now);
      if (!next && paused)
        starts = now + frozenCountdown;
      paused = next;
      ++revision;
    } else if (action == "leader") {
      int target = integer(data, "seat", -1, 0, 3);
      require(phase == "lobby" && target >= 0 && !clients[target].token.empty(),
              "Choose a connected human.");
      leader = target;
      ++revision;
    } else if (action == "offline") {
      require(phase == "lobby", "Match already started.");
      for (int i = 0; i < 4; ++i)
        require(i == seat || clients[i].token.empty() || now - clients[i].seen > 8,
                "A guest is connected.");
      for (int i = 0; i < 4; ++i)
        if (!clients[i].token.empty())
          leave(i);
    } else
      throw Failure(404, "Unknown room action.");
  }
  return {{"room", snapshot(now)}};
}

Json frame(const Json &before, const Json &now, unsigned sequence) {
  if (before.is_null() || before["phase"] != now["phase"] ||
      before["state"].is_null() != now["state"].is_null() ||
      (!now["state"].is_null() && before["state"]["round"] != now["state"]["round"]))
    return {{"frame", sequence}, {"room", now}};
  Json packet = {{"frame", sequence}, {"base", sequence - 1}};
  for (auto &[key, value] : now.items())
    if (key != "state" && before.at(key) != value)
      packet["patch"][key] = value;
  const auto &s = now["state"], &old = before["state"];
  if (!s.is_null()) {
    const auto &grid = s["grid"], &prior = old["grid"];
    if (grid.size() != prior.size())
      return {{"frame", sequence}, {"room", now}};
    for (size_t y = 0; y < grid.size(); ++y)
      if (grid[y].size() != prior[y].size())
        return {{"frame", sequence}, {"room", now}};
    if (s["terrainRevision"] != old["terrainRevision"])
      for (size_t y = 0; y < grid.size(); ++y)
        for (size_t x = 0; x < grid[y].size(); ++x)
          if (grid[y][x] != prior[y][x]) {
            packet["tiles"].push_back(y * grid[0].size() + x);
            packet["tiles"].push_back(grid[y][x]);
          }
    for (auto &[key, value] : s.items())
      if (key != "players" && key != "grid" && old.at(key) != value)
        packet["state"][key] = value;
    for (const auto &p : s["players"]) {
      size_t id = p["id"];
      for (auto &[key, value] : p.items())
        if (old["players"].at(id).at(key) != value)
          packet["players"][std::to_string(id)][key] = value;
    }
  }
  return packet.size() == 2 ? Json(nullptr) : packet;
}
} // namespace blastirmish::lan
