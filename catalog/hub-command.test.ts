// The hub's "Copy command" (site/hub/index.html): a ref goes into a shell command quoted, and only if it uses the
// safe characters (content.md#refs-and-urls). Pulls the three functions out of the page and runs them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const page = readFileSync(new URL('../site/hub/index.html', import.meta.url), 'utf8');
const grab = (name: string) => { const m = new RegExp(`const ${name} = .*;`).exec(page); assert.ok(m, `${name} in the page`); return m![0]; };
const src = [grab('roleOf'), grab('refOf'), grab('SAFE_REF'), grab('shq'), grab('commandFor')].join('\n') + '\nreturn { commandFor, shq };';
const { commandFor, shq } = new Function(src)();

test('hub copy command: a safe ref is single-quoted; a ref with shell characters gives no command', () => {
  assert.equal(commandFor({ walrus: 'walrus:ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac', kind: 'thing', words: ['creature'] }),
    "npx -y github:codecustard/continuum add 'walrus:ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac' --as foe");
  for (const ref of ['https://e.example/a;touch /tmp/x', 'https://e.example/$(id)', "https://e.example/a'b", 'https://e.example/`id`'])
    assert.doesNotMatch(commandFor({ ref, kind: 'thing' }), /npx/, ref);
  // and the quoting itself holds in a real shell, even for a quote in the text
  const marker = '/tmp/continuum-hub-quote-test';
  rmSync(marker, { force: true });
  const r = spawnSync('sh', ['-c', `printf %s ${shq(`x'; touch ${marker}; '$(touch ${marker})`)}`], { encoding: 'utf8' });
  assert.equal(r.stdout, `x'; touch ${marker}; '$(touch ${marker})`);
  assert.ok(!existsSync(marker));
});
