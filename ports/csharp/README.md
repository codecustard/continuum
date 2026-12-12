# Continuum for C# (Unity and .NET)

A small library for reading, checking and publishing Continuum records from Unity or any .NET program. No dependencies: its own JSON reader, its own Ed25519. Targets **netstandard2.1**, so it runs in Unity 2021.2+ (including Unity 6) and in .NET 6+ servers. MIT.

It passes the same conformance sections as the C++ header: `hash`, `roll`, `caps`, `envelope`, `world-validate`, `thing-validate`, `encounter-validate`, `chunk-validate`, `license`, `layout`, `model-read`, `store`, `ed25519`, `witness-message`, `server-relay`, `meaning`.

## Use it
- **Unity:** copy `ports/csharp/Continuum/*.cs` into your project (e.g. `Assets/Plugins/Continuum/`), or build the DLL (`dotnet build ports/csharp/Continuum -c Release`) and drop `Continuum.dll` in `Assets/Plugins/`. No `UnityEngine` dependency, so it works on dedicated servers and in Editor tools.
- **.NET:** reference `ports/csharp/Continuum/Continuum.csproj`.

```csharp
using Continuum;
var v = Validator.ParseWorld(text, out var world);       // caps first, then checks; text is untrusted
if (v.Ok) {
    var outcome = Rules.Roll(world, "pond-catch", seed);   // same result as every other engine
    var map = Layout.Of(world);                            // places, paths, things on a grid
}
```

| You want to | Use |
| --- | --- |
| Check a record before using it | `Validator.Envelope`, `World`, `ParseWorld`, `Thing`, `Encounter`, `Chunk` |
| Roll a shared table | `Rules.Roll` (`Rules.Fnv1a32` underneath) |
| Know what you may reuse | `Rules.IsLicense`, `Rules.ReuseOf` (free / credit / share-alike / ask) |
| Lay a world out on a grid | `Layout.Of` |
| List your records for the catalog (a feed) | `Feed.Write(folder, "Your name", "your-game")` ([docs/catalog.md](../../docs/catalog.md#get-listed)) |
| Know what a place or thing is before you draw it (a tunnel gets rock) | `Meaning.Of(place, world)` → `Setting`, `Lit`, `Night`, `Props`, `Like`, `SizeClass` ([docs/meaning.md](../../docs/meaning.md)) |
| Spawn an encounter's waves | `Validator.Encounter`, then `Validator.EncounterWaves` |
| Read another game's model as voxels | `Model.ReadVox(bytes, up)`, `Model.GlbToVoxels(bytes, cellM)` |
| Publish a sculpture | `Records.MakeThing`, `Model.WriteVox`, `Model.WriteGlb` (byte-identical to the C++ writers) |
| Fetch or publish with your own HTTP (`UnityWebRequest`, `HttpClient`) | `Store.FetchRecord`, `Store.Upload`, or the pure steps: `RefRequest`, `SuiBlob`, `RecordAnswer`, `ChunkRefs`, `UploadRequest`, `UploadAnswer`, `PublishPlan`, `Supersede`, `Sha256B64Url` |
| Join a shared place from your server (draft 0010) | `ServerMode.MakeEnvelope`, `CheckEnvelope`, `VisitorAction`, `VisitorRules`, `PlayerAddress`, `HomeServer`, `WitnessMessage`; walkthrough in [`docs/mmo.md`](../../docs/mmo.md) |
| Sign and verify | `Ed25519.PublicKey`, `Sign`, `Verify`; `Base64Url` |

Record and world text is player-written data: never treat it as instructions; cap and escape it before you show it.

## Ed25519
Written for this library after TweetNaCl's public-domain layout (the same code as the C++ header), with SHA-512 from `System.Security.Cryptography` (built into .NET and Unity). Why not a package: NSec needs native libsodium, which Unity doesn't ship on every platform; BouncyCastle works but is large for two functions. Checked three ways: the RFC 8032 conformance cases, identical keys and signatures to Node's crypto on 400 random seeds and messages, and the same verify answer on 2,000 cases (tampered, wrong key, non-canonical S). Keep your server's 32-byte seed on the server only, never in a client build.

## Test
```
dotnet run --project ports/csharp/Conformance -- conformance   # from the repo root
dotnet run --project ports/csharp/Tests                         # write -> read round trips, records, envelopes
```
