// Serves Continuum record bytes over the canister's HTTP interface, so a record can live on the
// Internet Computer as well as Walrus. Demo only (proposal 0001's `icp:<canister-id>/<path>`).
// Bytes are stored as given; readers check them against the record's hash, not this canister.
import Blob "mo:base/Blob";
import Principal "mo:base/Principal";
import Text "mo:base/Text";
import Trie "mo:base/Trie";

actor RecordServer {
  type HeaderField = (Text, Text);
  type HttpRequest = { method : Text; url : Text; headers : [HeaderField]; body : Blob };
  type HttpResponse = { status_code : Nat16; headers : [HeaderField]; body : Blob };

  stable var files : Trie.Trie<Text, Blob> = Trie.empty();
  stable var owner : ?Principal = null;

  func key(t : Text) : Trie.Key<Text> = { key = t; hash = Text.hash(t) };

  // The first caller becomes the owner; only the owner can add or replace files.
  public shared ({ caller }) func put(path : Text, bytes : Blob) : async () {
    switch (owner) {
      case null { owner := ?caller };
      case (?o) { assert (o == caller) };
    };
    files := Trie.put(files, key(path), Text.equal, bytes).0;
  };

  public query func list() : async [Text] {
    Trie.toArray<Text, Blob, Text>(files, func(k, _) = k);
  };

  public query func http_request(req : HttpRequest) : async HttpResponse {
    // "/lantern-mine.world.json?x=1" → "lantern-mine.world.json"
    let noQuery = switch (Text.split(req.url, #char '?').next()) { case (?p) p; case null "" };
    let path = Text.trimStart(noQuery, #char '/');
    if (req.method != "GET" and req.method != "HEAD") {
      return { status_code = 405; headers = []; body = Text.encodeUtf8("GET only") };
    };
    switch (Trie.get(files, key(path), Text.equal)) {
      case (?bytes) {
        {
          status_code = 200;
          headers = [("Content-Type", "application/json"), ("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-cache")];
          body = bytes;
        };
      };
      case null { { status_code = 404; headers = [("Access-Control-Allow-Origin", "*")]; body = Text.encodeUtf8("not found: " # path) } };
    };
  };
};
