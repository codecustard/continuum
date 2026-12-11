# Contact sheets for layer 2: one per world, rows = places, columns = side, top-down, 3D.
import json,sys,os
from PIL import Image, ImageDraw
idx=json.load(open('/tmp/mz/shots/index.json')) if os.path.exists('/tmp/mz/shots/index.json') else []
S='/tmp/mz/shots/'
worlds={}
for f in sorted(os.listdir(S)):
  if not f.endswith('.png') or f.startswith('sheet'): continue
  w,p,v=f[:-4].split('--'); worlds.setdefault(w,{}).setdefault(p,{})[v]=S+f
TW,TH=400,255
for w,places in worlds.items():
  rows=list(places.items())
  sheet=Image.new('RGB',(3*TW,len(rows)*(TH+18)),'white'); d=ImageDraw.Draw(sheet)
  for r,(p,vs) in enumerate(rows):
    for c,v in enumerate(['side','flat','3d']):
      if v not in vs: continue
      im=Image.open(vs[v]).convert('RGB'); im.thumbnail((TW-6,TH))
      sheet.paste(im,(c*TW+3,r*(TH+18)+18))
      d.text((c*TW+4,r*(TH+18)+3),f'{p} / {v}',fill='black')
  sheet.save(f'/tmp/mz/sheet-{w}.png')
  print(w,len(rows))
