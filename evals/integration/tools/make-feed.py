#!/usr/bin/env python3
"""Make the eval's fixture creatures: 6 CC0 thing records (written for this eval) + 1 with no license
(the license-gate test), each with a 32x32 picture. Run once; the output is committed.
    python3 evals/integration/tools/make-feed.py
"""
import json, os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'feed', 'records')

CREATURES = [
    # id, name, description, colors (body, accent), shape, license
    ('cave-bat', 'Cave Bat', 'A small bat that flies fast through dark tunnels and dives at anything carrying a light.',
     ('#5b4a6b', '#e8d36a'), 'bat', 'CC0-1.0'),
    ('moss-slime', 'Moss Slime', 'A slow green slime that splits in two when it is hit.',
     ('#6fae4b', '#2f5e28'), 'blob', 'CC0-1.0'),
    ('ember-beetle', 'Ember Beetle', 'An armored beetle with a glowing shell that leaves a burning trail.',
     ('#8a3b22', '#ffb347'), 'beetle', 'CC0-1.0'),
    ('frost-wisp', 'Frost Wisp', 'A pale ghostly light that drifts through walls and freezes what it touches.',
     ('#bfe6ff', '#6fb7e8'), 'wisp', 'CC0-1.0'),
    ('stone-golem', 'Stone Golem', 'A large, heavy golem of stacked rock that walks slowly and shrugs off arrows.',
     ('#8c8c8c', '#5a5a5a'), 'golem', 'CC0-1.0'),
    ('bog-toad', 'Bog Toad', 'A toad that swims through bogs, leaps at its prey and spits poison.',
     ('#7a8f3a', '#c9d86a'), 'toad', 'CC0-1.0'),
    ('lantern-moth', 'Lantern Moth', 'A big moth with glowing wings that swarms toward light.',
     ('#d9c27a', '#fff3b0'), 'bat', None),  # no license: reuse is "ask"
]

def draw(shape, body, accent):
    im = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if shape == 'bat':
        d.polygon([(2, 12), (12, 10), (16, 14), (20, 10), (30, 12), (24, 20), (16, 18), (8, 20)], fill=body)
        d.ellipse([12, 11, 20, 21], fill=body); d.point([(14, 14), (18, 14)], fill=accent)
    elif shape == 'blob':
        d.ellipse([4, 10, 28, 30], fill=body); d.ellipse([8, 8, 18, 18], fill=body)
        d.rectangle([11, 18, 12, 20], fill=accent); d.rectangle([19, 18, 20, 20], fill=accent)
    elif shape == 'beetle':
        d.ellipse([7, 6, 25, 28], fill=body); d.line([(16, 8), (16, 27)], fill=accent, width=1)
        d.ellipse([12, 2, 20, 9], fill=accent)
        for y in (12, 18, 24): d.line([(4, y), (8, y)], fill=body); d.line([(24, y), (28, y)], fill=body)
    elif shape == 'wisp':
        d.ellipse([8, 4, 24, 20], fill=accent); d.ellipse([10, 6, 22, 18], fill=body)
        d.polygon([(10, 14), (22, 14), (18, 30), (16, 24), (13, 30)], fill=body)
    elif shape == 'golem':
        d.rectangle([9, 3, 23, 11], fill=body); d.rectangle([5, 11, 27, 23], fill=body)
        d.rectangle([7, 23, 13, 30], fill=accent); d.rectangle([19, 23, 25, 30], fill=accent)
        d.point([(13, 7), (19, 7)], fill='#ffd166')
    elif shape == 'toad':
        d.ellipse([4, 12, 28, 28], fill=body); d.ellipse([6, 8, 13, 15], fill=body); d.ellipse([19, 8, 26, 15], fill=body)
        d.point([(9, 11), (22, 11)], fill='#111111'); d.line([(10, 22), (22, 22)], fill=accent)
    return im.resize((64, 64), Image.NEAREST)

os.makedirs(OUT, exist_ok=True)
for cid, name, desc, (body, accent), shape, lic in CREATURES:
    draw(shape, body, accent).save(os.path.join(OUT, f'{cid}.png'))
    rec = {
        'schema': 'continuum.content/0', 'game': 'continuum-examples', 'kind': 'thing', 'id': cid, 'name': name,
        'origin': {'author': 'continuum-evals', 'parent': None, 'game': 'continuum-examples'},
        'published': '2026-12-11T18:00:00Z',
        **({'license': lic} if lic else {}),
        'assets': {f'{cid}.png': f'{cid}.png'},
        'body': {'vocab': 'continuum.vocab/0', 'rating': 'everyone', 'thing': {
            'id': cid, 'is': 'creature', 'name': name, 'description': desc,
            'components': {'picture': {'image': f'{cid}.png', 'alt': f'Pixel art of a {name.lower()}'}},
        }},
    }
    with open(os.path.join(OUT, f'{cid}.json'), 'w') as f:
        json.dump(rec, f, indent=2); f.write('\n')
print('wrote', len(CREATURES), 'records to', os.path.relpath(OUT))
