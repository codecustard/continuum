// continuum_ws.hpp: a WebSocket client (RFC 6455) for a game server joining a shared place (docs/mmo.md).
// Framing only, no sockets, no TLS, no dependencies: you pass a send(bytes) function and feed it what your socket
// receives, the same pattern as the HTTP function in continuum.hpp. wss://: use your own TLS or a local TLS proxy.
//
//   continuum::ws::Client c([&](const std::string& b) { return my_socket_write(b); });
//   c.start("relay.example.org", "/");                      // after your TCP (or TLS) connect
//   for (auto& e : c.feed(my_socket_read())) {             // call whenever bytes arrive
//     if (e.kind == ws::Event::Open) c.send_text(join_envelope);
//     if (e.kind == ws::Event::Text) on_relay_message(e.data);  // pings are answered for you
//   }
// MIT. https://github.com/codecustard/continuum
#pragma once
#include <cstdint>
#include <functional>
#include <random>
#include <string>
#include <vector>

namespace continuum {
namespace ws {
namespace detail {
inline std::string sha1(const std::string& data) {
  uint32_t h[5] = {0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0};
  std::string m = data; uint64_t bits = uint64_t(data.size()) * 8;
  m += char(0x80); while (m.size() % 64 != 56) m += char(0);
  for (int i = 7; i >= 0; i--) m += char((bits >> (8 * i)) & 0xff);
  auto rol = [](uint32_t x, int n) { return (x << n) | (x >> (32 - n)); };
  for (size_t off = 0; off < m.size(); off += 64) {
    uint32_t w[80];
    for (int i = 0; i < 16; i++) w[i] = (uint32_t(uint8_t(m[off + 4 * i])) << 24) | (uint32_t(uint8_t(m[off + 4 * i + 1])) << 16) | (uint32_t(uint8_t(m[off + 4 * i + 2])) << 8) | uint8_t(m[off + 4 * i + 3]);
    for (int i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
    for (int i = 0; i < 80; i++) {
      uint32_t f, k;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; } else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; } else { f = b ^ c ^ d; k = 0xCA62C1D6; }
      uint32_t t = rol(a, 5) + f + e + k + w[i]; e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e;
  }
  std::string out; for (auto v : h) for (int i = 3; i >= 0; i--) out += char((v >> (8 * i)) & 0xff);
  return out;
}
inline std::string base64(const std::string& raw) {
  static const char* A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string out; size_t i = 0;
  for (; i + 2 < raw.size(); i += 3) {
    uint32_t v = (uint32_t(uint8_t(raw[i])) << 16) | (uint32_t(uint8_t(raw[i + 1])) << 8) | uint8_t(raw[i + 2]);
    for (int s = 18; s >= 0; s -= 6) out += A[(v >> s) & 63];
  }
  if (i + 1 == raw.size()) { uint32_t v = uint32_t(uint8_t(raw[i])) << 16; out += A[(v >> 18) & 63]; out += A[(v >> 12) & 63]; out += "=="; }
  else if (i + 2 == raw.size()) { uint32_t v = (uint32_t(uint8_t(raw[i])) << 16) | (uint32_t(uint8_t(raw[i + 1])) << 8); out += A[(v >> 18) & 63]; out += A[(v >> 12) & 63]; out += A[(v >> 6) & 63]; out += '='; }
  return out;
}
inline std::string lower(std::string s) { for (auto& c : s) if (c >= 'A' && c <= 'Z') c = char(c - 'A' + 'a'); return s; }
} // namespace detail

enum Opcode { Continuation = 0, TextOp = 1, BinaryOp = 2, CloseOp = 8, PingOp = 9, PongOp = 10 };

/** The Sec-WebSocket-Accept a server must answer for this key (RFC 6455 4.2.2). */
inline std::string accept_for(const std::string& key) { return detail::base64(detail::sha1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")); }

/** The client's opening request. key: base64 of 16 random bytes. */
inline std::string handshake_request(const std::string& host, const std::string& path, const std::string& key) {
  return "GET " + (path.empty() ? std::string("/") : path) + " HTTP/1.1\r\nHost: " + host + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
         "Sec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n";
}

/** Checks the server's answer headers (up to the blank line): 101, upgrade to websocket, the right accept. */
inline bool handshake_ok(const std::string& response, const std::string& key) {
  if (response.compare(0, 12, "HTTP/1.1 101") != 0) return false;
  bool upgrade = false, accept = false;
  size_t p = response.find("\r\n");
  while (p != std::string::npos && p + 2 < response.size()) {
    size_t e = response.find("\r\n", p + 2); if (e == std::string::npos) break;
    std::string line = response.substr(p + 2, e - p - 2); size_t c = line.find(':');
    if (c != std::string::npos) {
      std::string name = detail::lower(line.substr(0, c)), value = line.substr(c + 1);
      while (!value.empty() && (value[0] == ' ' || value[0] == '\t')) value.erase(0, 1);
      while (!value.empty() && (value.back() == ' ' || value.back() == '\t')) value.pop_back();
      if (name == "upgrade" && detail::lower(value) == "websocket") upgrade = true;
      if (name == "sec-websocket-accept" && value == accept_for(key)) accept = true;
    }
    p = e;
  }
  return upgrade && accept;
}

/** One client frame: FIN set, masked with mask (4 bytes), as every client frame must be. */
inline std::string frame(int opcode, const std::string& payload, const std::string& mask) {
  std::string f; f += char(0x80 | (opcode & 0x0f));
  uint64_t n = payload.size();
  if (n < 126) f += char(0x80 | n);
  else if (n < 65536) { f += char(0x80 | 126); f += char(n >> 8); f += char(n & 0xff); }
  else { f += char(0x80 | 127); for (int i = 7; i >= 0; i--) f += char((n >> (8 * i)) & 0xff); }
  f += mask.substr(0, 4);
  for (size_t i = 0; i < payload.size(); i++) f += char(payload[i] ^ mask[i % 4]);
  return f;
}

/** What came in. Text: a whole message (fragments joined). Close: data holds the code and reason. Error: data says why; the connection is done. */
struct Event { enum Kind { Open, Text, Binary, Close, Error } kind; std::string data; };

/** Reads server frames from bytes as they arrive. Answers pings through reply. Caps a message at max_message bytes. */
struct Reader {
  size_t max_message = 1 << 20;
  std::string buf, msg; int msg_op = -1; bool done = false;
  std::vector<Event> feed(const std::string& bytes, const std::function<void(int, const std::string&)>& reply) {
    std::vector<Event> out;
    if (done) return out;
    buf += bytes;
    auto fail = [&](const char* why) { out.push_back({Event::Error, why}); done = true; buf.clear(); };
    while (!done) {
      if (buf.size() < 2) break;
      uint8_t b0 = uint8_t(buf[0]), b1 = uint8_t(buf[1]);
      bool fin = b0 & 0x80; int op = b0 & 0x0f;
      if (b0 & 0x70) { fail("reserved bits set"); break; }
      if (b1 & 0x80) { fail("server frames must not be masked"); break; }
      uint64_t n = b1 & 0x7f; size_t head = 2;
      if (n == 126) { if (buf.size() < 4) break; n = (uint64_t(uint8_t(buf[2])) << 8) | uint8_t(buf[3]); head = 4; }
      else if (n == 127) { if (buf.size() < 10) break; n = 0; for (int i = 0; i < 8; i++) n = (n << 8) | uint8_t(buf[2 + i]); head = 10; }
      if (op >= 8 && (!fin || n > 125)) { fail("bad control frame"); break; }
      if (n > max_message || msg.size() + n > max_message) { fail("message too big"); break; }
      if (buf.size() < head + n) break;
      std::string payload = buf.substr(head, size_t(n)); buf.erase(0, head + size_t(n));
      if (op == PingOp) { reply(PongOp, payload); continue; }
      if (op == PongOp) continue;
      if (op == CloseOp) { out.push_back({Event::Close, payload}); reply(CloseOp, payload.substr(0, 2)); done = true; break; }
      if (op == Continuation) { if (msg_op < 0) { fail("continuation without a start"); break; } msg += payload; }
      else if (op == TextOp || op == BinaryOp) { if (msg_op >= 0) { fail("new message inside a fragmented one"); break; } msg_op = op; msg = payload; }
      else { fail("unknown opcode"); break; }
      if (fin) { out.push_back({msg_op == TextOp ? Event::Text : Event::Binary, msg}); msg.clear(); msg_op = -1; }
    }
    return out;
  }
};

/** A client: handshake, then frames. send(bytes) writes to your socket and returns false if it couldn't. */
struct Client {
  std::function<bool(const std::string&)> send;
  std::function<std::string(size_t)> random = [](size_t n) { static std::random_device rd; std::string s; for (size_t i = 0; i < n; i++) s += char(rd() & 0xff); return s; };
  std::string key, head; bool open = false, closed = false; Reader reader;
  explicit Client(std::function<bool(const std::string&)> send_fn) : send(std::move(send_fn)) {}
  bool start(const std::string& host, const std::string& path = "/") { key = detail::base64(random(16)); return send(handshake_request(host, path, key)); }
  bool send_frame(int op, const std::string& payload) { return !closed && send(frame(op, payload, random(4))); }
  bool send_text(const std::string& text) { return open && send_frame(TextOp, text); }
  bool close(uint16_t code = 1000) { bool ok = send_frame(CloseOp, std::string{char(code >> 8), char(code & 0xff)}); closed = true; return ok; }
  std::vector<Event> feed(const std::string& bytes) {
    std::vector<Event> out;
    std::string rest = bytes;
    if (!open) {
      head += rest; rest.clear();
      size_t end = head.find("\r\n\r\n");
      if (end == std::string::npos) { if (head.size() > 8192) out.push_back({Event::Error, "handshake too long"}); return out; }
      if (!handshake_ok(head.substr(0, end + 2), key)) { out.push_back({Event::Error, "handshake refused"}); closed = true; return out; }
      open = true; rest = head.substr(end + 4); head.clear();
      out.push_back({Event::Open, ""});
    }
    for (auto& e : reader.feed(rest, [&](int op, const std::string& p) { send_frame(op, p); })) {
      if (e.kind == Event::Close || e.kind == Event::Error) closed = true;
      out.push_back(e);
    }
    return out;
  }
};
} // namespace ws
} // namespace continuum
