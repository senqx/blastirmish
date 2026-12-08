// Desktop LAN host with an in-process arena and HTTP/SSE clients.
#include "room.hpp"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <functional>
#include <fstream>
#include <httplib.h>
#include <iostream>
#include <mutex>
#include <thread>
#ifdef __linux__
#include <arpa/inet.h>
#include <poll.h>
#include <unistd.h>
#endif

using namespace blastirmish::lan;
using Clock = std::chrono::steady_clock;
static double seconds() {
  return std::chrono::duration<double>(Clock::now().time_since_epoch()).count();
}
static void reply(httplib::Response &res, const Json &body, int status = 200) {
  res.status = status;
  res.set_header("Cache-Control", "no-store");
  res.set_content(body.dump(), "application/json");
}
// Android probes the Wi-Fi broadcast port and connects to the reply's source address.
#ifdef __linux__
static void advertise(const std::atomic<bool> &running, const std::function<Json()> &lobby) {
  const int fd = socket(AF_INET, SOCK_DGRAM, 0);
  if (fd < 0)
    return;
  sockaddr_in local{};
  local.sin_family = AF_INET;
  local.sin_port = htons(37088);
  if (bind(fd, reinterpret_cast<sockaddr *>(&local), sizeof(local)) != 0) {
    std::cerr << "Discovery port unavailable; join by address instead.\n";
    close(fd);
    return;
  }
  const std::string prefix = "BLASTIRMISH_DISCOVERY_V1 ";
  pollfd ready{fd, POLLIN, 0};
  while (running) {
    if (poll(&ready, 1, 250) <= 0)
      continue;
    char buffer[256];
    sockaddr_in remote{};
    socklen_t size = sizeof(remote);
    auto count =
        recvfrom(fd, buffer, sizeof(buffer), 0, reinterpret_cast<sockaddr *>(&remote), &size);
    if (count != static_cast<ssize_t>(prefix.size() + 16))
      continue;
    std::string query(buffer, count);
    if (query.compare(0, prefix.size(), prefix) != 0 ||
        query.find_first_not_of("0123456789abcdefABCDEF", prefix.size()) != std::string::npos)
      continue;
    auto reply = lobby();
    if (reply.is_null())
      continue;
    reply["nonce"] = query.substr(prefix.size());
    const auto data = reply.dump();
    sendto(fd, data.data(), data.size(), 0, reinterpret_cast<sockaddr *>(&remote), size);
  }
  close(fd);
}
#endif
int main(int argc, char **argv) {
  if (argc < 3 || argc > 5) {
    std::cerr << "native_host WEB_ROOT PORT [--scripted | --tick-log FILE | --bind ADDRESS]\n";
    return 2;
  }
  const bool scripted = argc == 4 && std::string(argv[3]) == "--scripted";
  std::ofstream tickLog;
  if (argc == 5 && std::string(argv[3]) == "--tick-log")
    tickLog.open(argv[4]);
  const bool bindAddress = argc == 5 && std::string(argv[3]) == "--bind";
  if ((argc == 4 && !scripted) || (argc == 5 && !bindAddress && !tickLog.is_open()))
    return 2;
  const std::string root = argv[1];
  const std::string version = Json::parse(std::ifstream(root + "/build.json")).at("version");
  Room room(scripted);
  std::mutex mutex;
  double virtualTime = 1000;
  auto now = [&] { return scripted ? virtualTime : seconds(); };
  httplib::Server server;
#ifdef __linux__
  // Match the Python listener so either host can take over the port after shutdown.
  server.set_socket_options([](int fd) {
    const int on = 1;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &on, sizeof(on));
  });
#endif
  server.new_task_queue = [] { return new httplib::ThreadPool(12); };
  server.set_payload_max_length(8192);
  server.set_write_timeout(3);
  server.set_read_timeout(5);
  if (!server.set_mount_point("/", root))
    return 2;
  server.set_file_extension_and_mimetype_mapping("mjs", "text/javascript");
  server.set_file_extension_and_mimetype_mapping("wasm", "application/wasm");
  const auto id =
      std::to_string(std::random_device{}()) + "-" + std::to_string(std::random_device{}());
  const int port = std::stoi(argv[2]);
  auto lobby = [&]() -> Json {
    std::lock_guard lock(mutex);
    auto r = room.snapshot(now());
    if (r["phase"] != "lobby" || r["leader"].is_null())
      return nullptr;
    const auto &slots = r["slots"];
    const auto players =
        std::count_if(slots.begin(), slots.end(), [](const auto &s) { return !s.is_null(); });
    if (players == 4)
      return nullptr;
    return {{"id", id},
            {"port", port},
            {"version", version},
            {"players", players},
            {"mode", r["mode"]},
            {"name", slots[r["leader"].get<int>()]["name"].get<std::string>() + "'s lobby"}};
  };
  server.Get("/api/version", [&](const auto &, auto &res) {
    res.set_header("Access-Control-Allow-Origin", "*");
    reply(res, {{"version", version}, {"id", id}});
  });
  server.Get("/api/info", [&](const httplib::Request &req, auto &res) {
    std::lock_guard lock(mutex);
    reply(res, {{"lan", true},
                {"addresses", {"http://" + req.get_header_value("Host")}},
                {"engineRunning", room.running()}});
  });
  server.Get("/api/discover", [&](const httplib::Request &req, httplib::Response &res) {
    Json list = Json::array();
    auto entry = lobby();
    if (!entry.is_null()) {
      entry["url"] = "http://" + req.get_header_value("Host");
      list.push_back(std::move(entry));
    }
    reply(res, {{"servers", list}});
  });
  server.Post(R"(/api/([a-z]+))", [&](const httplib::Request &req, httplib::Response &res) {
    try {
      auto origin = req.get_header_value("Origin");
      if (!origin.empty() && origin != "http://" + req.get_header_value("Host"))
        throw Failure(400, "Use the host page.");
      auto data = Json::parse(req.body);
      if (!data.is_object())
        throw Failure(400, "Expected JSON object.");
      const std::string action = req.matches[1];
      if (action == "join" && (!data.contains("version") || data["version"] != version))
        throw Failure(409, "Update to the host version.");
      auto auth = req.get_header_value("Authorization");
      Json result;
      {
        std::lock_guard lock(mutex);
        result =
            room.request(action, auth.rfind("Bearer ", 0) == 0 ? auth.substr(7) : "", data, now());
      }
      reply(res, result);
    } catch (const Failure &e) {
      reply(res, {{"error", e.what()}}, e.status);
    } catch (const Json::exception &) {
      reply(res, {{"error", "Invalid JSON or room option."}}, 400);
    }
  });
  server.Get("/api/events", [&](const httplib::Request &req, httplib::Response &res) {
    const auto token = req.get_param_value("token");
    {
      std::lock_guard lock(mutex);
      if (!room.contains(token)) {
        reply(res, {{"error", "Join first."}}, 401);
        return;
      }
    }
    res.set_header("Cache-Control", "no-store");
    res.set_chunked_content_provider(
        "text/event-stream", [&, token, prior = Json(nullptr), seq = 1u,
                              last = seconds()](size_t, httplib::DataSink &sink) mutable {
          Json r;
          {
            std::lock_guard lock(mutex);
            if (room.contains(token))
              r = room.snapshot(now());
          }
          if (r.is_null()) {
            sink.done();
            return true;
          }
          auto packet = frame(prior, r, seq);
          if (!packet.is_null()) {
            auto text = "data: " + packet.dump() + "\n\n";
            if (!sink.write(text.data(), text.size()))
              return false;
            prior = std::move(r);
            ++seq;
            last = seconds();
          } else if (seconds() - last >= 15) {
            if (!sink.write(": keepalive\n\n", 13))
              return false;
            last = seconds();
          }
          std::this_thread::sleep_for(
              std::chrono::milliseconds(prior["phase"] == "game" ? 50 : 300));
          return true;
        });
  });
  if (!server.bind_to_port(bindAddress ? argv[4] : "127.0.0.1", port))
    return 1;
  std::atomic<bool> running{true};
#ifdef __linux__
  std::thread discovery;
  if (bindAddress)
    discovery = std::thread(advertise, std::cref(running), lobby);
#endif
  std::thread clock([&] {
    double previous = seconds();
    if (scripted) {
      // Local test driver advances time on stdin. No test controls on HTTP.
      double dt;
      while (std::cin >> dt && dt > 0 && dt <= .1) {
        {
          std::lock_guard lock(mutex);
          virtualTime += dt;
          room.advance(virtualTime, dt);
        }
        std::cout << "ok\n" << std::flush;
      }
      server.stop();
      return;
    }
    while (running) {
      std::this_thread::sleep_for(std::chrono::milliseconds(50));
      double t;
      {
        std::lock_guard lock(mutex);
        t = seconds();
        room.advance(t, t - previous);
      }
      if (tickLog.is_open())
        tickLog << t - previous << std::endl;
      previous = t;
    }
  });
  server.listen_after_bind();
  running = false;
  clock.join();
#ifdef __linux__
  if (discovery.joinable())
    discovery.join();
#endif
}
