// continuum_feed.hpp (optional): write a feed (continuum.feed/0) for a folder of your records, so the catalog can
// list them without a pull request per record: every continuum.content/0 .json file under the folder, by relative
// path, with the sha256 of its bytes. Host the folder anywhere (https), register the feed's URL once
// (docs/catalog.md#get-listed). Same output as packages/world/bin/write-feed.ts and ContinuumRecords.write_feed.
//   auto r = continuum::write_feed("published", "Your name", "your-game");   // writes published/feed.json
// MIT. https://github.com/codecustard/continuum
#pragma once
#include "continuum.hpp"
#include <filesystem>
#include <fstream>
#include <sstream>

namespace continuum {
struct FeedResult { bool ok = false; std::string error, path; int records = 0; std::vector<std::string> skipped; };

inline FeedResult write_feed(const std::string& folder, const std::string& publisher, const std::string& game, std::string out = "") {
  namespace fs = std::filesystem;
  FeedResult res;
  res.path = out.empty() ? (fs::path(folder) / "feed.json").string() : out;
  std::vector<std::string> files;
  const auto skip = fs::path(res.path).lexically_normal();
  for (auto& e : fs::recursive_directory_iterator(folder))
    if (e.is_regular_file() && e.path().extension() == ".json" && e.path().lexically_normal() != skip)
      files.push_back(fs::relative(e.path(), folder).generic_string());
  std::sort(files.begin(), files.end());
  json::Array records;
  for (auto& rel : files) {
    std::ifstream in(fs::path(folder) / rel, std::ios::binary);
    std::stringstream ss; ss << in.rdbuf(); std::string bytes = ss.str();
    json::Value r;
    try { r = json::parse(bytes); } catch (...) { continue; }
    if (r["schema"].str() != "continuum.content/0") continue;  // not a record
    if (bytes.size() > 512 * 1024) { res.skipped.push_back(rel + ": over 512 KB"); continue; }
    if (r["game"].str() != game) { res.skipped.push_back(rel + ": game is " + r["game"].str() + ", not " + game); continue; }
    records.push_back(json::Object{{"url", rel}, {"hash", "sha256-" + sha256_b64url(bytes)}});
  }
  if (records.size() > 500) { res.error = std::to_string(records.size()) + " records; a feed lists at most 500"; return res; }
  res.records = int(records.size());
  json::Value feed = json::Object{{"feed", "continuum.feed/0"}, {"publisher", publisher}, {"game", game}, {"records", records}};
  std::ofstream(res.path, std::ios::binary) << json::stringify(feed) << "\n";
  res.ok = true;
  return res;
}
} // namespace continuum
