#!/usr/bin/env node
// continuum: find Continuum records and bring one into your game.
//   continuum search <words> [--kind thing] [--like creature] [--game g] [--usable] [--catalog <url|file>]
//   continuum add <ref> [--as foe] [--to continuum] [--project <game folder, default .>] [--owner-ok "who said yes, where"] [--catalog <url|file>]
// <ref>: walrus:<blob>, sui:0x…, an https URL, a file, or a catalog name like suikoi/world:the-pond.
// Check records, feeds and game manifests (no clone needed), and write a feed (docs/feeds.md):
//   continuum validate <files or folders> [--manifest continuum.game.json] [--report]
//   continuum feed <folder> --publisher "Your name" --game your-game [--out feed.json]
// Shared places (docs/mmo.md), no install needed:
//   continuum relay [--port 8787] [--places places.json] [--log-dropped] [--no-watch] [--max-watchers 64] [--allow-legacy-join]
//   continuum watch --relay ws://… --place <world ref> [--verbs wave] [--seconds S]   (read-only, no key)
//   continuum keygen <server name>
//   continuum game-server --name n --key file --relay ws://… --place <world ref> [--visitors wave] [--bots 2 --seconds 30]
//   continuum bots --to ws://127.0.0.1:PORT --world <world ref> [--room dock] [--players 2] [--side] [--log seen.jsonl]
import { search, add, clean } from '../src/add.ts';
import { validateMain } from '../../world/bin/validate.ts';
import { writeFeed } from '../../world/bin/write-feed.ts';
import { relayMain, keygenMain, gameServerMain, botsMain, watchMain } from '../../relay/src/cli.ts';

const [cmd, ...rest] = process.argv.slice(2);
const flag = (k: string) => { const i = rest.indexOf(k); return i >= 0 ? rest.splice(i, 2)[1] : undefined; };
const bool = (k: string) => { const i = rest.indexOf(k); return i >= 0 ? (rest.splice(i, 1), true) : false; };
const usage = () => { console.error('usage:\n  continuum validate <files or folders>   |   continuum feed <folder> --publisher "Name" --game slug [--out feed.json]   (docs/feeds.md)\n  continuum relay | keygen <name> | game-server … | bots … | watch …   (shared places: docs/mmo.md)\n  continuum search <words> [--kind k] [--like noun] [--game g] [--usable] [--catalog <url|file>] [--json]\n  continuum add <ref> [--as role] [--to dir] [--owner-ok "who, where"] [--catalog <url|file>] [--json]'); process.exit(2); };

if (cmd === 'validate') { if (!rest.length) usage(); process.exit(validateMain(rest) ? 1 : 0); }
else if (cmd === 'feed') {
  const out = flag('--out'), publisher = flag('--publisher'), game = flag('--game');
  if (!rest[0] || !publisher || !game) usage();
  const r = writeFeed(rest[0], { publisher: publisher!, game: game!, out });
  console.log(`wrote ${r.out}: ${r.records} records`);
  for (const s of r.skipped) console.log(`  skipped ${s}`);
  process.exit(validateMain([r.out]) ? 1 : 0); // and check what we wrote
}
else if (cmd === 'relay') await relayMain(rest);
else if (cmd === 'keygen') { if (!rest[0]) usage(); keygenMain(rest[0]); }
else if (cmd === 'watch') await watchMain(rest);
else if (cmd === 'game-server') await gameServerMain(rest);
else if (cmd === 'bots') { await botsMain(rest); process.exit(0); }
else if (cmd === 'search') {
  const o = { kind: flag('--kind'), like: flag('--like'), game: flag('--game'), catalog: flag('--catalog'), limit: Number(flag('--limit') ?? 20), usable: bool('--usable') };
  const asJson = bool('--json');
  const hits = await search(rest.join(' '), o);
  if (asJson) console.log(JSON.stringify(hits.map((r) => ({ ref: r.ref, name: r.name, kind: r.kind, game: r.game, words: r.words, license: r.license, reuse: r.reuse, author: r.author, publisher: r.publisher })), null, 1));
  else {
    if (!hits.length) console.log('nothing found');
    for (const r of hits) console.log(`${clean(r.name, 40).padEnd(40)} ${String(r.kind).padEnd(7)} ${clean(r.game, 20).padEnd(20)} ${String(r.reuse).padEnd(11)} ${clean(r.license ?? 'no license', 14).padEnd(14)} ${r.ref}`);
    if (o.usable) { // say what --usable left out, so a record someone asked for by name isn't silently missing
      const asks = (await search(rest.join(' '), { ...o, usable: false, limit: 500 })).filter((r) => r.reuse === 'ask');
      if (asks.length) console.log(`(${asks.length} more need their owner's OK first, left out by --usable: ${asks.slice(0, 5).map((r) => clean(r.name, 30)).join(', ')}${asks.length > 5 ? ', …' : ''})`);
    }
  }
} else if (cmd === 'add') {
  const o = { as: flag('--as'), to: flag('--to'), ownerOk: flag('--owner-ok'), catalog: flag('--catalog'), project: flag('--project') };
  const asJson = bool('--json');
  const ref = rest[0];
  if (!ref) usage();
  const r = await add(ref, o);
  if (asJson) console.log(JSON.stringify(r, null, 1));
  else if (!r.ok) console.error(`not added: ${r.error}`);
  else {
    console.log(`added "${r.name}" (${r.kind}, ${r.license ?? 'owner OK'}) as ${r.stub.role}${r.stub.role_from === 'guess' ? ' (a guess: pass --as to choose)' : ''}`);
    console.log(`  pinned ${r.ref} ${r.hash}`);
    for (const [k, p] of Object.entries(r.files)) console.log(`  ${k.padEnd(14)} ${p}`);
    for (const w of r.warnings) console.log(`  note: ${w}`);
    console.log('  next: map the stub to your game\'s own rules; keep the credit.');
  }
  process.exit(r.ok ? 0 : 1);
} else usage();
