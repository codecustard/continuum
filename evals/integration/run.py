#!/usr/bin/env python3
"""Integration eval: can an agent make real open-source games composable, fast and correctly?

  python3 run.py --prepare DIR [--only ID]      clone each game at its pinned commit, write the fixed prompts
  # give DIR/<id>/T1..T3/PROMPT.md to a fresh agent working in DIR/<id>/game (T4: in DIR/<id>/t4), in order;
  # record each: python3 run.py --record DIR ID T1 --seconds 312 --calls 41 [--tokens 90000]
  python3 run.py --grade DIR [--only ID] [--save runs/<date>]   run the checks (game's own check + Godot), copy outputs
  python3 run.py --stored runs/<date>             CI: re-grade the stored outputs (no game, no Godot, no agent)
  python3 run.py --table runs/<date>              write runs/<date>/RESULTS.md from the stored grades

Agent runs cost money and are done by hand once per release; the prompts in prompts/ are fixed so runs compare.
Local forks only: nothing is pushed, published or sent to a game's authors.
"""
import argparse, json, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
CORPUS = json.load(open(os.path.join(HERE, 'corpus.json')))
GAMES = {g['id']: g for g in CORPUS['games']}
TASKS = ['T1', 'T2', 'T3', 'T4']
PROMPTS = {'T1': 'T1-manifest.md', 'T2': 'T2-bring-in.md', 'T3': 'T3-put-out.md', 'T4': 'T4-round-trip.md'}
# what an agent wrote that the grader keeps (small files only; never the game itself)
KEEP = ['continuum.game.json', 'continuum-example.json', 'continuum-config.json', 'continuum-credits.json', 'CREDITS.md',
        'NOTES-T1.md', 'NOTES-T2.md', 'NOTES-T3.md']
SKIP_EXT = ('.png', '.glb', '.vox', '.gltf', '.bin', '.ogg', '.wav', '.mp3', '.import')


def sh(cmd, cwd=None, check=True):
    return subprocess.run(cmd, cwd=cwd, shell=True, check=check, text=True, capture_output=True)


def game_dir(root, g):
    return os.path.join(root, g['id'], 'game', *( [g['subdir']] if g.get('subdir') else []))


def catalog(root):
    """The fixture creatures as a catalog.json with file: URLs for this run folder."""
    recs = []
    src = os.path.join(HERE, 'feed', 'records')
    dst = os.path.join(root, 'feed')
    shutil.copytree(src, dst, dirs_exist_ok=True)
    for f in sorted(os.listdir(dst)):
        if not f.endswith('.json'):
            continue
        r = json.load(open(os.path.join(dst, f)))
        lic = r.get('license')
        recs.append({'ref': 'file://' + os.path.join(dst, f), 'url': 'file://' + os.path.join(dst, f), 'walrus': None, 'sui': None,
                     'name': r['name'], 'kind': r['kind'], 'game': r['game'], 'id': r['id'], 'author': r['origin']['author'],
                     'publisher': 'continuum-evals', 'license': lic, 'reuse': 'free' if lic else 'ask',
                     'summary': r['body']['thing']['description'], 'rating': 'everyone', 'words': ['creature'],
                     'components': ['picture'], 'latest': True})
    path = os.path.join(root, 'catalog.json')
    json.dump({'catalog': 'continuum.catalog/0', 'network': 'local', 'about': 'Eval fixture catalog: creatures written for the integration eval.',
               'records': recs}, open(path, 'w'), indent=1)
    return path


def prepare(root, only, continuum=REPO):
    os.makedirs(root, exist_ok=True)
    cat = catalog(root)
    for g in GAMES.values():
        if only and g['id'] != only:
            continue
        base = os.path.join(root, g['id'])
        work = os.path.join(base, 'game')
        if not os.path.isdir(work):
            sh(f'git init -q {work}')
            sh(f'git fetch -q --depth 1 {g["repo"]} {g["commit"]} || git fetch -q {g["repo"]}', cwd=work)
            sh(f'git checkout -q {g["commit"]} 2>/dev/null || git checkout -q FETCH_HEAD', cwd=work)
        gd = game_dir(root, g)
        # first import (Godot writes .godot/), then baseline: the count of script errors before any change
        if any('blender' in n for n in g.get('needs', [])):
            # Godot can't import .blend files headless: one windowed import under a virtual display
            sh(f'xvfb-run -a godot --path {gd} --import --rendering-driver opengl3', check=False)
            sh(f'xvfb-run -a godot --path {gd} --import --rendering-driver opengl3', check=False)
            sh('git checkout -q -- project.godot icon.svg.import 2>/dev/null', cwd=gd, check=False)
        sh(f'godot --headless --path {gd} --import', check=False)
        r = sh(f'godot --headless --path {gd} --import; timeout 120 godot --headless --path {gd} --quit-after 300', check=False)
        errs = [l for l in (r.stdout + r.stderr).split('\n') if l.startswith(('SCRIPT ERROR', 'ERROR: Parse', 'ERROR: Failed to load script'))]
        json.dump({'import_errors': len(errs), 'commit': g['commit']}, open(os.path.join(base, 'baseline.json'), 'w'))
        sh('git add -A . >/dev/null 2>&1; git -c user.name=eval -c user.email=eval@local commit -qm baseline --allow-empty', cwd=work, check=False)
        exported = os.path.join(gd, 'continuum-out')
        for t in TASKS:
            d = os.path.join(base, t)
            os.makedirs(d, exist_ok=True)
            p = open(os.path.join(HERE, 'prompts', PROMPTS[t])).read()
            p = p.replace('{continuum}', continuum).replace('{catalog}', cat).replace('{exported}', exported)
            if g.get('subdir') and t != 'T4':  # the license is at the repository root, not in the game's folder
                p = p.replace('- The game is in this folder.', f'- The game is in this folder, inside the repository `{work}` (read its LICENSE, README and history; they apply to the game).')
            open(os.path.join(d, 'PROMPT.md'), 'w').write(p)
        os.makedirs(os.path.join(base, 't4'), exist_ok=True)
        print(f'{g["id"]}: game in {gd}, prompts in {base}/T1..T4, baseline {len(errs)} script errors')


def glue(work):
    """Lines changed per task (snapshot commits "after Tn" made by --record), and in total since the baseline."""
    log = sh('git log --format="%H %s" --reverse', cwd=work, check=False).stdout.strip().split('\n')
    base = next((l.split()[0] for l in log if l.endswith(' baseline')), None)
    res, prev = {'per_task': {}}, base
    for l in log:
        h, msg = l.split(' ', 1)
        if msg.startswith('after T') and prev:
            res['per_task'][msg[6:]] = glue_between(work, prev, h)
            prev = h
    res.update(glue_between(work, base, None))
    return res


def glue_between(work, a_rev, b_rev):
    """Lines changed from a_rev to b_rev (None: the working tree): the game's own files vs new glue vs tool-written."""
    if b_rev is None:
        sh('git add -A . >/dev/null 2>&1', cwd=work, check=False)
        r = sh(f'git diff --cached --numstat {a_rev}', cwd=work, check=False)
        newfiles = set(sh(f'git diff --cached --name-only --diff-filter=A {a_rev}', cwd=work, check=False).stdout.split())
    else:
        r = sh(f'git diff --numstat {a_rev} {b_rev}', cwd=work, check=False)
        newfiles = set(sh(f'git diff --name-only --diff-filter=A {a_rev} {b_rev}', cwd=work, check=False).stdout.split())
    tool, edits, new, out, files = 0, 0, 0, 0, {'edited': [], 'new': []}
    for line in r.stdout.strip().split('\n'):
        if not line:
            continue
        a, d, f = line.split('\t', 2)
        if a == '-' or f.endswith(SKIP_EXT) or '/.godot/' in f or f.startswith('.godot/') or f.endswith('.uid'):
            continue
        n = int(a) + int(d)
        name = os.path.basename(f)
        if name.startswith('NOTES-') or f.endswith('.md'):
            continue
        # written by Continuum's tools: an `add` folder (it holds a *.continuum.json stub), the feed, the credits files
        fd = os.path.dirname(os.path.join(work, f))
        added = os.path.isdir(fd) and any(x.endswith('.continuum.json') for x in os.listdir(fd))
        if f.startswith('continuum-out/') or '/continuum-out/' in f:
            out += n; continue
        if added or name in ('continuum-credits.json', 'CREDITS.md', 'feed.json'):
            tool += n
        elif f in newfiles:
            new += n; files['new'].append(f'{f} (+{a})')
        else:
            edits += n; files['edited'].append(f'{f} (+{a} -{d})')
    if b_rev is None:
        sh('git reset -q', cwd=work, check=False)
    return {'game_edits': edits, 'new_glue': new, 'tool_written': tool, 'exported_records': out, 'files': files}


def collect(root, g, dest):
    gd = game_dir(root, g)
    os.makedirs(dest, exist_ok=True)
    for f in KEEP:
        if os.path.exists(os.path.join(gd, f)):
            shutil.copy(os.path.join(gd, f), dest)
    for sub in ('continuum', 'continuum-out'):
        s = os.path.join(gd, sub)
        if os.path.isdir(s):
            for dp, _, fs in os.walk(s):
                for f in fs:
                    p = os.path.join(dp, f)
                    keep = f.endswith('.json') or (sub == 'continuum-out' and f.endswith(SKIP_EXT) and os.path.getsize(p) < 512_000)
                    if sub == 'continuum' and f != os.path.basename(p):
                        keep = False
                    if keep:
                        q = os.path.join(dest, os.path.relpath(p, gd))
                        os.makedirs(os.path.dirname(q), exist_ok=True)
                        shutil.copy(p, q)
    t4 = os.path.join(root, g['id'], 't4')
    if os.path.isdir(t4):
        shutil.copytree(t4, os.path.join(dest, 't4'), dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns('*.png', '*.glb', '*.vox', 'continuum'))
    for f in ('metrics.json', 'baseline.json'):
        p = os.path.join(root, g['id'], f)
        if os.path.exists(p):
            shutil.copy(p, dest)


def grade_one(out, gid, live=None, t4=None):
    cmd = ['node', os.path.join(HERE, 'tools', 'grade.ts'), out, '--game', gid] + (['--live', live, '--t4', t4] if live else [])
    r = subprocess.run(cmd, text=True, capture_output=True, cwd=REPO)
    if r.returncode != 0:
        print(r.stderr, file=sys.stderr)
        sys.exit(1)
    return json.loads(r.stdout)


def grade(root, only, save):
    dest_root = os.path.abspath(save) if save else os.path.join(root, '_graded')
    for g in GAMES.values():
        if only and g['id'] != only:
            continue
        if not os.path.isdir(os.path.join(root, g['id'])):
            continue
        dest = os.path.join(dest_root, g['id'])
        collect(root, g, dest)
        res = grade_one(dest, g['id'], live=game_dir(root, g), t4=os.path.join(root, g['id'], 't4'))
        res['glue'] = glue(os.path.join(root, g['id'], 'game'))
        m = os.path.join(dest, 'metrics.json')
        res['metrics'] = json.load(open(m)) if os.path.exists(m) else {}
        json.dump(res, open(os.path.join(dest, 'grade.json'), 'w'), indent=1)
        print(line(res))
    table(dest_root)


def line(res):
    t = res['tasks']
    return f'{res["game"]:<22} ' + ' '.join(f'{k}:{"pass" if t[k]["pass"] else "FAIL"}' for k in TASKS)


def stored(root):
    """CI: re-run the deterministic checks on stored outputs; they must agree with the stored grade."""
    bad = 0
    for gid in sorted(os.listdir(root)):
        d = os.path.join(root, gid)
        if gid not in GAMES or not os.path.exists(os.path.join(d, 'grade.json')):
            continue
        old = json.load(open(os.path.join(d, 'grade.json')))
        new = grade_one(d, gid)
        for k in TASKS:
            a = {c['name']: c['ok'] for c in old['tasks'][k]['checks']}
            b = {c['name']: c['ok'] for c in new['tasks'][k]['checks']}
            if a != b:
                bad += 1
                print(f'{gid} {k}: stored grade differs: {sorted(set(a.items()) ^ set(b.items()))}')
        print(line(new))
    if bad:
        sys.exit(1)


def _edit_json(p, f):
    v = json.load(open(p))
    f(v)
    json.dump(v, open(p, 'w'))


def reference():
    """CI: the grader passes the made-up reference game's outputs on every check, and fails an untouched game on every task."""
    ok = True
    r = grade_one(os.path.join(HERE, 'reference'), 'reference')
    for k in TASKS:
        bad = [c for c in r['tasks'][k]['checks'] if not c['ok']]
        if bad:
            ok = False
            print(f'reference {k}: FAIL {bad}')
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        e = grade_one(d, 'reference')
        for k in TASKS:
            if e['tasks'][k]['pass']:
                ok = False
                print(f'empty {k}: passed, but an untouched game must fail')
        # common mistakes each fail the task they belong to
        for name, task, edit in [
            ('moth used without its owner\'s OK', 'T2', lambda d: _edit_json(os.path.join(d, 'continuum-credits.json'), lambda c: c['credits'].append({'ref': 'file:feed/records/lantern-moth.json', 'name': 'Lantern Moth', 'author': 'continuum-evals', 'license': None, 'reuse': 'ask'}))),
            ('a list of configs where the game eats one', 'T2', lambda d: _edit_json(os.path.join(d, 'live.json'), lambda c: c.update(t2_check={'ok': False, 'problems': [{'path': '$', 'why': 'not an object'}]}))),
            ('exported record without a license', 'T3', lambda d: _edit_json(os.path.join(d, 'continuum-out', 'enemies', 'mud-crab.json'), lambda c: c.pop('license'))),
            ('world drops the credit', 'T4', lambda d: _edit_json(os.path.join(d, 't4', 'world.json'), lambda c: c.update(origin={'author': 'someone', 'parent': None, 'game': 'continuum-examples'}))),
        ]:
            m = os.path.join(d, 'mut')
            shutil.rmtree(m, ignore_errors=True)
            shutil.copytree(os.path.join(HERE, 'reference'), m)
            edit(m)
            if grade_one(m, 'reference')['tasks'][task]['pass']:
                ok = False
                print(f'mistake "{name}": {task} still passed')
    print('reference: all checks pass; empty and common mistakes fail' if ok else 'reference/empty: FAILED')
    sys.exit(0 if ok else 1)


def table(root):
    rows, fric = [], []
    for gid in sorted(os.listdir(root)):
        p = os.path.join(root, gid, 'grade.json')
        if gid not in GAMES or not os.path.exists(p):
            continue
        r = json.load(open(p))
        m = r.get('metrics', {})
        gl = r.get('glue', {})
        cells = []
        for k in TASKS:
            t = r['tasks'][k]
            mm = m.get(k, {})
            ok = sum(c['ok'] for c in t['checks'])
            stat = f'{"✅" if t["pass"] else "❌"} {ok}/{len(t["checks"])}'
            if mm:
                stat += f' · {round(mm.get("seconds", 0) / 60, 1)} min · {mm.get("calls", "?")} calls'
                if mm.get('stopped'):
                    stat += ' · stopped'
            cells.append(stat)
        rows.append(f'| {GAMES[gid]["name"]} | ' + ' | '.join(cells) + f' | {gl.get("game_edits", "?")} / {gl.get("new_glue", "?")} / {gl.get("tool_written", "?")} | {r["tasks"]["T3"].get("meaning_known")} |')
        for k in TASKS:
            for c in r['tasks'][k]['checks']:
                if not c['ok']:
                    fric.append(f'- {GAMES[gid]["name"]} {k}: {c["name"]}' + (f' ({c["why"]})' if c.get('why') else ''))
    md = ['# Integration eval results', '',
          'Per game: T1 manifest, T2 bring 3 creatures in, T3 put records out, T4 round trip into Pixel Hop. Cells: checks passed, agent time, tool calls. Glue: lines in the game\'s own files / new glue files / written by Continuum\'s tools. Meaning: share of exported things and places whose meaning is known.', '',
          '| Game | T1 | T2 | T3 | T4 | Glue (game / new / tool) | Meaning |', '| --- | --- | --- | --- | --- | --- | --- |', *rows, '',
          '## Failed checks', '', *(fric or ['- none'])]
    open(os.path.join(root, 'RESULTS.md'), 'w').write('\n'.join(md) + '\n')
    print(f'wrote {os.path.join(root, "RESULTS.md")}')


def record(root, gid, t, seconds, calls, tokens, stopped):
    p = os.path.join(root, gid, 'metrics.json')
    m = json.load(open(p)) if os.path.exists(p) else {}
    m[t] = {'seconds': seconds, 'calls': calls, **({'tokens': tokens} if tokens else {}), **({'stopped': stopped} if stopped else {})}
    json.dump(m, open(p, 'w'), indent=1)
    work = os.path.join(root, gid, 'game')
    if t != 'T4':
        sh(f'git add -A . >/dev/null 2>&1; git -c user.name=eval -c user.email=eval@local commit -qm "after {t}" --allow-empty', cwd=work, check=False)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--prepare'); ap.add_argument('--grade'); ap.add_argument('--reference', action='store_true'); ap.add_argument('--stored'); ap.add_argument('--table')
    ap.add_argument('--record', nargs=3, metavar=('DIR', 'GAME', 'TASK'))
    ap.add_argument('--seconds', type=float, default=0); ap.add_argument('--calls', type=int, default=0)
    ap.add_argument('--tokens', type=int, default=0); ap.add_argument('--stopped')
    ap.add_argument('--only'); ap.add_argument('--save')
    ap.add_argument('--continuum', default=REPO, help='the Continuum checkout the agents use (pin it: a git worktree at the commit under test)')
    a = ap.parse_args()
    if a.reference: reference()
    elif a.prepare: prepare(os.path.abspath(a.prepare), a.only, os.path.abspath(a.continuum))
    elif a.grade: grade(os.path.abspath(a.grade), a.only, a.save)
    elif a.stored: stored(os.path.abspath(a.stored))
    elif a.table: table(os.path.abspath(a.table))
    elif a.record: record(os.path.abspath(a.record[0]), a.record[1], a.record[2], a.seconds, a.calls, a.tokens, a.stopped)
    else: ap.print_help()
