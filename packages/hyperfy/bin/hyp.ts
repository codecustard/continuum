// node packages/hyperfy/bin/hyp.ts to <record.json> <ref> <model.glb> <out.hyp>
// node packages/hyperfy/bin/hyp.ts from <in.hyp> <out-dir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { thingToHyp, hypToThing } from '../src/hyp.ts';

const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'to' && a.length === 4) {
  const out = thingToHyp(JSON.parse(readFileSync(a[0], 'utf8')), a[1], readFileSync(a[2]));
  writeFileSync(a[3], out);
  console.log(`${a[3]}: ${out.length} bytes`);
} else if (cmd === 'from' && a.length === 2) {
  const { record, glb, lost } = hypToThing(readFileSync(a[0]));
  mkdirSync(a[1], { recursive: true });
  writeFileSync(join(a[1], 'thing.json'), JSON.stringify(record, null, 2) + '\n');
  if (glb) writeFileSync(join(a[1], 'model.glb'), glb);
  console.log(`lost: ${lost.join(', ') || 'nothing'}`);
} else {
  console.error('usage: hyp.ts to <record.json> <ref> <model.glb> <out.hyp> | from <in.hyp> <out-dir>');
  process.exit(2);
}
