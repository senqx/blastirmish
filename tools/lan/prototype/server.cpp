// Opt-in loopback host for comparing desktop room implementations.
#include "room.hpp"
#include <chrono>
#include <fstream>
#include <httplib.h>
#include <iostream>
#include <mutex>
#include <thread>

using namespace prototype;
using Clock = std::chrono::steady_clock;
static double seconds() {
  return std::chrono::duration<double>(Clock::now().time_since_epoch()).count();
}
static void reply(httplib::Response &res, const Json &body, int status = 200) {
  res.status = status;
  res.set_header("Cache-Control", "no-store");
  res.set_content(body.dump(), "application/json");
}
int main(int argc, char **argv) {
  if (argc < 3 || argc > 5) {
    std::cerr << "native_host WEB_ROOT PORT [--scripted | --tick-log FILE]\n";
    return 2;
  }
  const bool scripted = argc == 4 && std::string(argv[3]) == "--scripted";
  std::ofstream tickLog;
  if (argc == 5 && std::string(argv[3]) == "--tick-log")
    tickLog.open(argv[4]);
  if ((argc == 4 && !scripted) || (argc == 5 && !tickLog.is_open()))
    return 2;
  const std::string root = argv[1];
  const std::string version = Json::parse(std::ifstream(root + "/build.json")).at("version");
  Room room(scripted);
  std::mutex mutex;
  double virtualTime = 1000;
  auto now = [&] { return scripted ? virtualTime : seconds(); };
  httplib::Server server;
  server.new_task_queue = [] { return new httplib::ThreadPool(12); };
  server.set_payload_max_length(8192);
  server.set_write_timeout(3);
  server.set_read_timeout(5);
  if (!server.set_mount_point("/", root))
    return 2;
  server.set_file_extension_and_mimetype_mapping("mjs", "text/javascript");
  server.set_file_extension_and_mimetype_mapping("wasm", "application/wasm");
  auto info = [&] {
    return Json{{"lan", true}, {"addresses", Json::array()}, {"engineRunning", room.running()}};
  };
  server.Get("/api/version", [&](const auto &, auto &res) {
    reply(res, {{"version", version}, {"id", "prototype"}});
  });
  server.Get("/api/info", [&](const auto &, auto &res) {
    std::lock_guard lock(mutex);
    reply(res, info());
  });
  server.Get("/api/discover", [&](const httplib::Request &req, httplib::Response &res) {
    std::lock_guard lock(mutex);
    auto r = room.snapshot(now());
    Json list = Json::array();
    if (r["phase"] == "lobby" && !r["leader"].is_null()) {
      auto &slots = r["slots"];
      int humans = 0;
      for (auto &slot : slots)
        if (!slot.is_null() && slot["kind"] == "human")
          ++humans;
      list.push_back(
          {{"name", slots[r["leader"].get<int>()]["name"].get<std::string>() + "'s lobby"},
           {"players", humans},
           {"mode", r["mode"]},
           {"url", "http://" + req.get_header_value("Host")},
           {"version", version}});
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
  if (!server.bind_to_port("127.0.0.1", std::stoi(argv[2])))
    return 1;
  std::atomic<bool> running{true};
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
}
