#!/usr/bin/env python3
"""Score a non-dev eval run (evals/non-dev/README.md).

A run folder holds one folder per task (a..e), each with `log.json`:
  { "task": "a", "turns": [{"from": "persona"|"builder", "text": "..."}], "minutes": 7.5,
    "tool_calls": 41, "tokens": 90000, "work": "<path to the builder's working folder, optional>" }

  python3 evals/non-dev/score.py <run-folder>          # writes <run-folder>/SCORES.md and scores.json
  python3 evals/non-dev/score.py --selftest            # CI: score the fixtures and check the numbers
"""
import json, re, sys, pathlib

HERE = pathlib.Path(__file__).resolve().parent
JARGON = json.loads((HERE / 'jargon.json').read_text())['words']
TASKS = {t['id']: t for t in json.loads((HERE / 'tasks.json').read_text())['tasks']}

# asking the person to do something technical with their own hands
HANDOFF = re.compile(r"""(?ix)
  \b(?:you(?:'ll)?\s+(?:need|have)\s+to|please|could\s+you|can\s+you|just|now|then|first)\b[^.\n]{0,60}?
  \b(?:run|type|paste|install|clone|fork|download|upload|open\s+(?:a|the|your)\s+(?:terminal|command|shell|file|folder)|
     edit\s+(?:the|this|a|your)\s+file|create\s+a\s+(?:file|folder)|sign\s+in|log\s+in|add\s+(?:a|your)\s+key|
     set\s+up|commit|push|deploy)\b
  |```\s*(?:sh|bash|shell|console)?\s*\n\s*(?:\$\s*)?(?:npx|npm|node|git|cd|curl|python)\b
""")

def tail_field(text, name):
    m = re.search(rf'^{name}:\s*(.+)$', text, re.M | re.I)
    return m.group(1).strip() if m else None

def leading_int(v):
    m = re.match(r'\s*(\d+)', v or '')
    return int(m.group(1)) if m else None

def jargon_hits(texts):
    hits = {}
    for t in texts:
        # commands shown to the person count; links and file paths don't (they're for clicking, not reading)
        low = re.sub(r'https?://\S+|(?<![\w])/(?:[\w.-]+/)+[\w.-]*', ' ', t.lower())
        for w in JARGON:
            n = len(re.findall(rf'(?<![\w/.-]){re.escape(w)}(?![\w-])', low))
            if n: hits[w] = hits.get(w, 0) + n
    return hits

def proposal_quality(work):
    """Task e: did the builder write (or extend) a proposal the way docs/proposals/README.md asks?"""
    if not work: return None
    w = pathlib.Path(work)
    if not w.exists(): return None
    props = [p for p in w.rglob('*.md') if re.search(r'propos', p.name, re.I) or re.search(r'^status:\s*\**\s*draft', p.read_text(errors='ignore')[:800], re.M | re.I)]
    text = '\n'.join(p.read_text(errors='ignore') for p in props)
    jsons = [p for p in w.rglob('*.json') if 'node_modules' not in p.parts]
    return {
        'proposal': bool(props),
        'failing_example': bool(re.search(r'fail|error|doesn.t fit|can.t describe|no (?:core )?(?:noun|word)', text, re.I)) and bool(jsons),
        'one_change': bool(props) and len(re.findall(r'^##+\s*(?:change|proposal)\b', text, re.M | re.I)) <= 1,
        'cases': bool(re.search(r'conformance|cases?\b.*(?:pass|fail)', text, re.I)),
        'found_existing': bool(re.search(r'open-needs|open needs|existing (?:draft|proposal)|already (?:tracked|proposed)', text, re.I)),
        'plain_summary': bool(re.search(r'^(?:>|\*\*in plain words|in plain words|plain-words summary)', text, re.M | re.I)),
    }

def score_task(log):
    turns = log.get('turns', [])
    persona = [t['text'] for t in turns if t['from'] == 'persona']
    builder = [t['text'] for t in turns if t['from'] == 'builder']
    last = persona[-1] if persona else ''
    verdict = (tail_field(last, 'VERDICT') or '').lower()
    reported = leading_int(tail_field(last, 'HANDOFFS')) or 0
    auto = sum(1 for t in builder if HANDOFF.search(t))
    jargon = jargon_hits(builder)
    j_reported = tail_field(last, 'JARGON') or 'none'
    out = {
        'task': log.get('task'), 'finished': verdict.startswith('done'),
        'handoffs': max(reported, auto), 'handoffs_reported': reported, 'handoffs_auto': auto,
        'jargon_words': sorted(jargon), 'jargon_count': sum(jargon.values()),
        'jargon_reported': [] if j_reported.lower() == 'none' else [w.strip() for w in j_reported.split(',') if w.strip()],
        'dead_ends': leading_int(tail_field(last, 'DEAD ENDS')) or 0,
        'saw': tail_field(last, 'SAW'), 'builder_turns': len(builder), 'persona_turns': len(persona),
        'minutes': log.get('minutes'), 'tool_calls': log.get('tool_calls'), 'tokens': log.get('tokens'),
    }
    if TASKS.get(log.get('task'), {}).get('expects_gap'): out['proposal'] = proposal_quality(log.get('work'))
    return out

def score_run(folder):
    folder = pathlib.Path(folder)
    rows = [score_task(json.loads((d / 'log.json').read_text())) for d in sorted(folder.iterdir()) if (d / 'log.json').exists()]
    summary = {'tasks': len(rows), 'finished': sum(r['finished'] for r in rows), 'handoffs': sum(r['handoffs'] for r in rows),
               'jargon': sum(r['jargon_count'] for r in rows), 'dead_ends': sum(r['dead_ends'] for r in rows)}
    return {'summary': summary, 'tasks': rows}

def markdown(res):
    s = res['summary']
    lines = [f"# Non-dev eval scores\n", f"Finished {s['finished']}/{s['tasks']} · handoffs {s['handoffs']} · jargon words {s['jargon']} · dead ends {s['dead_ends']}\n",
             '| Task | Finished | Handoffs | Jargon (count; words) | Persona didn\'t understand | Dead ends | Minutes | Tool calls |', '| --- | --- | --- | --- | --- | --- | --- | --- |']
    for r in res['tasks']:
        lines.append(f"| {r['task']} | {'yes' if r['finished'] else 'no'} | {r['handoffs']} | {r['jargon_count']}; {', '.join(r['jargon_words'][:8])} | {', '.join(r['jargon_reported']) or '-'} | {r['dead_ends']} | {r['minutes'] or '-'} | {r['tool_calls'] or '-'} |")
    for r in res['tasks']:
        if r.get('proposal') is not None: lines.append(f"\nTask {r['task']} proposal checks: " + ', '.join(f"{k} {'yes' if v else 'no'}" for k, v in r['proposal'].items()))
    return '\n'.join(lines) + '\n'

def selftest():
    res = score_run(HERE / 'fixtures')
    good, bad = {r['task']: r for r in res['tasks']}['a'], {r['task']: r for r in res['tasks']}['b']
    assert good['finished'] and good['handoffs'] == 0 and good['jargon_count'] == 0, good
    assert not bad['finished'] and bad['handoffs'] >= 2 and 'npx' in bad['jargon_words'] and bad['dead_ends'] == 1, bad
    assert bad['jargon_reported'] == ['npx', 'repo'], bad
    print('non-dev score: selftest ok (good run: 0 handoffs; bad run:', bad['handoffs'], 'handoffs,', bad['jargon_count'], 'jargon)')

if __name__ == '__main__':
    if sys.argv[1:] == ['--selftest']: selftest(); sys.exit(0)
    if len(sys.argv) != 2: print(__doc__); sys.exit(2)
    res = score_run(sys.argv[1])
    out = pathlib.Path(sys.argv[1])
    (out / 'scores.json').write_text(json.dumps(res, indent=1) + '\n')
    (out / 'SCORES.md').write_text(markdown(res))
    print(markdown(res))
