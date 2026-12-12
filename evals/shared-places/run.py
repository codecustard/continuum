#!/usr/bin/env python3
"""Shared-places eval: can an agent open a game's room to players from other games, and keep it right?

  python3 run.py --prepare DIR                 clone games at pinned commits, keys, place list, fixed prompts
  # per game, in order, a fresh cold agent gets DIR/<game>/P*/PROMPT.md (working in DIR/<game>/game);
  # record each: python3 run.py --record DIR <game> P1 --seconds 400 --calls 30 [--tokens N]
  python3 run.py --grade DIR --label after-p1  run the scenario (relay restart, impostor) with every game that has a
                                                continuum-portal.json, score the matrix, write DIR/<label>/RESULTS.md
  python3 run.py --selftest                    the scenario with Pixel Hop and a stand-in game: every cell must pass

Agents use public GitHub + npx for Continuum. Local forks only; nothing is published; no contact with authors.
"""
import argparse, json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
CORPUS = json.load(open(os.path.join(HERE, 'corpus.json')))
GAMES = {g['id']: g for g in CORPUS['games']}
POND = os.path.join(REPO, 'packages/world/fixtures/pond.world.json')
TASKS = {'P1': 'P1-open-room.md', 'P2': 'P2-both-ways.md', 'P3': 'P3-stay-up.md', 'P4': 'P4-doors.md', 'P0': 'P0-visitor-only.md'}


def sh(cmd, cwd=None, check=True):
    return subprocess.run(cmd, cwd=cwd, shell=True, check=check, text=True, capture_output=True)


def keygen(root, name):
    p = os.path.join(root, 'keys', f'{name}.key')
    if not os.path.exists(p):
        r = sh(f'node {REPO}/packages/relay/bin/game-server.ts --keygen {name}')
        open(p, 'w').write(r.stdout)
    return json.load(open(p))


def places(root, names):
    servers = [{'name': n, 'key': keygen(root, n)['key']} for n in names]
    json.dump([{'schema': 'continuum.place/0', 'place': 'suikoi/world:the-pond', 'servers': servers}], open(os.path.join(root, 'places.json'), 'w'), indent=1)


def prepare(root):
    os.makedirs(os.path.join(root, 'keys'), exist_ok=True)
    shutil.copy(POND, os.path.join(root, 'pond.world.json'))
    places(root, ['pixel-hop'] + list(GAMES))
    setup = open(os.path.join(HERE, 'prompts', '_setup.md')).read()
    for g in GAMES.values():
        work = os.path.join(root, g['id'], 'game')
        if not os.path.isdir(work):
            sh(f'git init -q {work}')
            sh(f'git fetch -q --depth 1 {g["repo"]} {g["commit"]}', cwd=work)
            sh('git checkout -q FETCH_HEAD', cwd=work)
        sh(f'godot --headless --path {work} --import', check=False)
        sh('git add -A . >/dev/null 2>&1; git -c user.name=eval -c user.email=eval@local commit -qm baseline --allow-empty', cwd=work, check=False)
        for t in g['tasks']:
            d = os.path.join(root, g['id'], t)
            os.makedirs(d, exist_ok=True)
            p = open(os.path.join(HERE, 'prompts', TASKS[t])).read() + setup
            p = (p.replace('__POND__', os.path.join(root, 'pond.world.json')).replace('__NAME__', g['id']).replace('__KEY__', os.path.join(root, 'keys', f'{g["id"]}.key'))
                 .replace('__PLACES__', os.path.join(root, 'places.json')).replace('__PHKEY__', os.path.join(root, 'keys', 'pixel-hop.key')).replace('__TASK__', t).replace('__PORT__', str(8811 + list(GAMES).index(g['id']))))
            open(os.path.join(d, 'PROMPT.md'), 'w').write(p)
        print(f'{g["id"]}: {work}, tasks {", ".join(g["tasks"])}')


def record(root, gid, t, seconds, calls, tokens):
    p = os.path.join(root, gid, 'metrics.json')
    m = json.load(open(p)) if os.path.exists(p) else {}
    m[t] = {'seconds': seconds, 'calls': calls, **({'tokens': tokens} if tokens else {})}
    json.dump(m, open(p, 'w'), indent=1)
    sh(f'git add -A . >/dev/null 2>&1; git -c user.name=eval -c user.email=eval@local commit -qm "after {t}" --allow-empty', cwd=os.path.join(root, gid, 'game'), check=False)


GLUE_KINDS = [  # first match wins; quote "game code" (bridge + drawing), never the total
    ('record copy', r'\.world\.json$'),
    ('tests', r'(^|/)(tests?|spec)/|(^|/)tools/check_|_test\.|test_'),
    ('harness/bots', r'continuum-portal|portal_harness|(^|/)[^/]*bot[^/]*\.(gd|mjs|js|ts|py|sh)$|continuum_portal\.sh$'),
    ('config', r'\.(cfg|csv|ini|toml)$|continuum-places\.json$|project\.godot$|\.gitignore$|^screenshots/'),
    ('game code', r'.'),  # bridge + drawing the place; split those two by hand (the write-up does)
]


def glue_split(work):
    """Changed lines by kind (GLUE_KINDS). The heuristics are coarse; the per-file list is in the result to check by eye."""
    sh('git add -A . >/dev/null 2>&1', cwd=work, check=False)
    base = sh('git log --format=%H --grep=^baseline$', cwd=work, check=False).stdout.split()[0]
    r = sh(f'git diff --cached --numstat {base}', cwd=work, check=False).stdout
    sh('git reset -q', cwd=work, check=False)
    by, files = {}, {}
    for l in r.strip().split('\n'):
        if not l:
            continue
        a, d, f = l.split('\t', 2)
        if a == '-' or f.endswith(('.md', '.uid', '.import')) or '.godot/' in f or 'addons/continuum/' in f:
            continue
        kind = next(k for k, pat in GLUE_KINDS if re.search(pat, f))
        by[kind] = by.get(kind, 0) + int(a) + int(d)
        files.setdefault(kind, []).append(f)
    return {'by': by, 'files': files}


def glue(work):
    sh('git add -A . >/dev/null 2>&1', cwd=work, check=False)
    base = sh('git log --format=%H --grep=^baseline$', cwd=work, check=False).stdout.split()[0]
    r = sh(f'git diff --cached --numstat {base}', cwd=work, check=False).stdout
    sh('git reset -q', cwd=work, check=False)
    lines = 0
    for l in r.strip().split('\n'):
        if not l:
            continue
        a, d, f = l.split('\t', 2)
        if a == '-' or f.endswith(('.md', '.uid', '.import')) or '.godot/' in f or 'addons/continuum/' in f:  # the copied addon is ours, not glue
            continue
        lines += int(a) + int(d)
    return lines


def places_score(work):
    """Their continuum-places.json against meaning() of each room (the meaning eval's rule: setting, and lit)."""
    p = os.path.join(work, 'continuum-places.json')
    if not os.path.exists(p):
        return None
    js = f"""const w=JSON.parse(require('fs').readFileSync({json.dumps(POND)},'utf8'));const n=JSON.parse(require('fs').readFileSync({json.dumps(p)},'utf8'));
import('{REPO}/packages/world/src/index.ts').then(m=>{{let ok=0,all=0;for(const e of (Array.isArray(n)?n:[])){{const pl=w.body.places.find(q=>q.id===e.id);if(!pl)continue;all++;const r=m.meaning(pl,w);if(r.setting===e.setting&&(e.lit===undefined||r.lit===e.lit))ok++;}}console.log(JSON.stringify({{ok,all}}))}})"""
    r = subprocess.run(['node', '-e', js], text=True, capture_output=True)
    try:
        return json.loads(r.stdout.strip().split('\n')[-1])
    except Exception:
        return {'error': r.stderr[-200:]}


def grade(root, label):
    games = []
    for g in GAMES.values():
        work = os.path.join(root, g['id'], 'game')
        cp = os.path.join(work, 'continuum-portal.json')
        if os.path.exists(cp):
            try:
                pj = json.load(open(cp))
                games.append({'name': g['id'], 'dir': work, 'command': pj['command'], **({'capture': pj['capture']} if pj.get('capture') else {})})
            except Exception as e:
                print(f'{g["id"]}: bad continuum-portal.json: {e}')
    run = os.path.join(root, label)
    shutil.rmtree(run, ignore_errors=True)
    os.makedirs(run)
    shutil.copytree(os.path.join(root, 'keys'), os.path.join(run, 'keys'))
    shutil.copy(os.path.join(root, 'places.json'), run)
    json.dump({'games': games}, open(os.path.join(run, 'scenario.json'), 'w'), indent=1)
    subprocess.run(['node', os.path.join(HERE, 'harness', 'scenario.ts'), run, '--seconds', '40'], cwd=REPO)
    score = json.load(open(os.path.join(run, 'score.json')))
    extra = {}
    for g in GAMES.values():
        work = os.path.join(root, g['id'], 'game')
        m = os.path.join(root, g['id'], 'metrics.json')
        extra[g['id']] = {'glue_lines': glue(work), 'glue_split': glue_split(work), 'places': places_score(work), 'metrics': json.load(open(m)) if os.path.exists(m) else {}}
    score['games'] = extra
    json.dump(score, open(os.path.join(run, 'score.json'), 'w'), indent=1)
    table(run, score)


def table(run, s):
    names = list(s['matrix'])
    cell = lambda c: ('✅' if c['sees'] else '❌') + ('✅' if c['moves'] >= 5 else '❌') + ('✅' if c['clean_leave'] else '❌') + ('✅' if c['seen_after_restart'] else '❌')
    md = ['# Shared places: results', '', 'Cells: observer (row) sees subject (column): sees it · moves land (≥5) · clean leave (no ghosts) · seen again after the relay restart.', '',
          '| sees → | ' + ' | '.join(names) + ' |', '| --- |' + ' --- |' * len(names)]
    for o in names:
        md.append(f'| **{o}** | ' + ' | '.join('·' if o == t else cell(s['matrix'][o][t]) for t in names) + ' |')
    md += ['', f'- Out-of-rules verb (`dance`) dropped by the relay: {s["dropped_logged"]} logged; shown anyway: {s["dance_seen"]}; `wave` shown: {s["wave_seen"]}',
           f'- Impostor (pixel-hop name, wrong key) shown by anyone: {s["impostor_shown"]}',
           '- Pixel Hop → others: side-view path line kept (dock runs N–S: x = 0.5): ' + ', '.join(f'{o} {s["matrix"][o]["pixel-hop"]["side_view_line"]}' for o in names if o != 'pixel-hop'),
           '- Latency Pixel Hop → observer (p50 ms): ' + ', '.join(f'{o} {s["matrix"][o]["pixel-hop"]["latency_ms_p50"]}' for o in names if o != 'pixel-hop'),
           '- Doors shown: ' + ', '.join(f'{o} {[(d.get("id"), d.get("shown_as")) for d in v]}' for o, v in s['doors'].items() if v), '']
    for gid, e in s.get('games', {}).items():
        m = e['metrics']
        md.append(f'- {gid}: glue {e["glue_lines"]} lines (game code {e.get("glue_split", {}).get("by", {}).get("game code", "?")}; ' + ', '.join(f'{k} {n}' for k, n in e.get('glue_split', {}).get('by', {}).items() if k != 'game code') + f'); places {e["places"]}; ' + ', '.join(f'{t} {round(v["seconds"] / 60, 1)} min / {v["calls"]} calls' for t, v in m.items()))
    open(os.path.join(run, 'RESULTS.md'), 'w').write('\n'.join(md) + '\n')
    print('\n'.join(md))


def selftest():
    import tempfile
    root = tempfile.mkdtemp(prefix='sp-self-')
    os.makedirs(os.path.join(root, 'keys'))
    places(root, ['pixel-hop', 'stand-in'])
    cmd = f'node {HERE}/harness/pixel-hop-bot.ts --name stand-in --relay {{relay}} --key {{key}} --out {{out}} --seconds {{seconds}} --linger 10'
    # a stand-in capture: a flat 1280x720 PNG (the step's plumbing, not a real screenshot)
    cap = f'{sys.executable} -c "import zlib,struct,sys;w,h={{width}},{{height}};c=lambda t,d:struct.pack(\'>I\',len(d))+t+d+struct.pack(\'>I\',zlib.crc32(t+d));open(sys.argv[1],\'wb\').write(b\'\\x89PNG\\r\\n\\x1a\\n\'+c(b\'IHDR\',struct.pack(\'>IIBBBBB\',w,h,8,2,0,0,0))+c(b\'IDAT\',zlib.compress(b\'\\x00\'*(w*3+1)*h))+c(b\'IEND\',b\'\'))" {{png}}'
    json.dump({'games': [{'name': 'stand-in', 'dir': root, 'command': cmd, 'capture': cap}]}, open(os.path.join(root, 'scenario.json'), 'w'))
    subprocess.run(['node', os.path.join(HERE, 'harness', 'scenario.ts'), root, '--seconds', '25'], cwd=REPO, capture_output=True)
    s = json.load(open(os.path.join(root, 'score.json')))
    bad = [f'{o}->{t}: {k}' for o in s['matrix'] for t, c in s['matrix'][o].items() for k in ('sees', 'clean_leave', 'seen_after_restart') if not c[k]]
    bad += [] if s['dropped_logged'] >= 1 else ['out-of-rules verb not dropped']
    bad += ['impostor shown'] if s['impostor_shown'] else []
    bad += [] if s.get('impostor_refused') == ['bad-signature'] else [f'impostor refused for {s.get("impostor_refused")}, not bad-signature']
    bad += [] if s.get('captures', {}).get('stand-in', {}).get('ok') else [f'capture step: {s.get("captures")}']
    print('selftest: every cell passes' if not bad else f'selftest FAILED: {bad}')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--prepare'); ap.add_argument('--grade'); ap.add_argument('--label', default='graded')
    ap.add_argument('--record', nargs=3); ap.add_argument('--seconds', type=float, default=0); ap.add_argument('--calls', type=int, default=0); ap.add_argument('--tokens', type=int, default=0)
    ap.add_argument('--selftest', action='store_true')
    a = ap.parse_args()
    if a.selftest: selftest()
    elif a.prepare: prepare(os.path.abspath(a.prepare))
    elif a.grade: grade(os.path.abspath(a.grade), a.label)
    elif a.record: record(os.path.abspath(a.record[0]), a.record[1], a.record[2], a.seconds, a.calls, a.tokens)
    else: ap.print_help()
