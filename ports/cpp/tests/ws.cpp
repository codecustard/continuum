// Runs tests/ws-cases.json (RFC 6455 framing) against continuum_ws.hpp. Live check against a relay:
//   ./ws-test tests/ws-cases.json --live 127.0.0.1 8787   (POSIX sockets here only; the header has none)
#include "continuum.hpp"
#include "continuum_ws.hpp"
#include <fstream>
#include <iostream>
#include <iterator>
#ifdef __unix__
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#endif
using namespace continuum;
static std::string unhex(const std::string& h) { std::string o; for (size_t i = 0; i + 1 < h.size(); i += 2) o += char(std::stoi(h.substr(i, 2), nullptr, 16)); return o; }
static std::string hex(const std::string& s) { static const char* H = "0123456789abcdef"; std::string o; for (unsigned char c : s) { o += H[c >> 4]; o += H[c & 15]; } return o; }
static std::string bytes(const json::Value& v) {
  if (v.is_string()) return unhex(v.s);
  std::string o = unhex(v["head"].str()), r = unhex(v["repeat"].str());
  for (int i = 0; i < (int)v["times"].num(); i++) o += r;
  return o;
}
static bool same(const std::string& got, const json::Value& want) {
  if (want.is_object() && want.get("sha256")) return got.size() == (size_t)want["bytes"].num() && hex(got.substr(0, 14)) == want["head"].str() && sha256_b64url(got) == want["sha256"].str();
  return got == bytes(want);
}
int main(int argc, char** argv) {
  std::ifstream in(argc > 1 ? argv[1] : "tests/ws-cases.json");
  std::string text((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
  auto doc = json::parse(text);
  int pass = 0, total = 0;
  for (auto& c : doc["cases"].items()) {
    auto& i = c["input"]; auto& e = c["expect"]; std::string g = c["group"].str(); bool ok = false;
    if (g == "accept") ok = ws::accept_for(i.str()) == e.str();
    else if (g == "frame") ok = same(ws::frame((int)i["opcode"].num(), bytes(i["payload"]), unhex(i["mask"].str())), e);
    else if (g == "handshake") ok = ws::handshake_ok(i["response"].str(), i["key"].str()) == e.b;
    else if (g == "read") {
      ws::Reader r; if (i["max_message"].is_number()) r.max_message = (size_t)i["max_message"].n;
      std::vector<ws::Event> ev; std::vector<std::pair<int, std::string>> replies;
      for (auto& ch : i["chunks"].items()) for (auto& x : r.feed(bytes(ch), [&](int op, const std::string& p) { replies.push_back({op, p}); })) ev.push_back(x);
      auto& we = e["events"].items(); auto& wr = e["replies"].items();
      ok = ev.size() == we.size() && replies.size() == wr.size();
      static const char* kinds[] = {"open", "text", "binary", "close", "error"};
      for (size_t k = 0; ok && k < ev.size(); k++) ok = kinds[ev[k].kind] == we[k].items()[0].str() && (ev[k].kind == ws::Event::Error || same(ev[k].data, we[k].items()[1]));
      for (size_t k = 0; ok && k < replies.size(); k++) ok = replies[k].first == (int)wr[k].items()[0].num() && replies[k].second == unhex(wr[k].items()[1].str());
    }
    total++; if (ok) pass++; else std::cout << "FAIL " << g << ": " << c["name"].str() << "\n";
  }
  std::cout << (pass == total ? "pass  " : "FAIL  ") << "ws-framing: " << pass << "/" << total << "\n";
  int live_fail = 0;
#ifdef __unix__
  if (argc > 4 && std::string(argv[2]) == "--live") { // join a shared place on a real relay over plain TCP
    int fd = socket(AF_INET, SOCK_STREAM, 0); sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons((uint16_t)std::stoi(argv[4])); inet_pton(AF_INET, argv[3], &a.sin_addr);
    if (connect(fd, (sockaddr*)&a, sizeof a) != 0) { std::cout << "FAIL live: no connection\n"; return 1; }
    ws::Client c([&](const std::string& b) { return ::send(fd, b.data(), b.size(), 0) == (ssize_t)b.size(); });
    c.start(std::string(argv[3]) + ":" + argv[4]);
    std::string seed(32, '\x09'), got; bool welcomed = false;
    for (int rounds = 0; rounds < 50 && !welcomed && !c.closed; rounds++) {
      char buf[65536]; ssize_t n = recv(fd, buf, sizeof buf, 0); if (n <= 0) break;
      for (auto& ev : c.feed(std::string(buf, size_t(n)))) {
        if (ev.kind == ws::Event::Open) c.send_text(json::stringify(make_server_envelope("suikoi/world:the-pond", "cpp-test", 0, "2026-12-09T20:00:00Z", "{\"t\":\"join\",\"visitors\":[\"wave\"]}", seed)));
        if (ev.kind == ws::Event::Text) { got = ev.data; welcomed = json::parse(ev.data)["t"].str() == "welcome"; }
        if (ev.kind == ws::Event::Error) std::cout << "  " << ev.data << "\n";
      }
    }
    c.close(); ::close(fd);
    std::cout << (welcomed ? "pass  " : "FAIL  ") << "live: joined the relay's place over continuum_ws.hpp: " << got.substr(0, 120) << "\n";
    if (!welcomed) live_fail = 1;
  }
#endif
  return pass == total && !live_fail ? 0 : 1;
}
