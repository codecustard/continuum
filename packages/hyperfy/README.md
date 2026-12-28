# Hyperfy adapter

Turns a Continuum `thing` (with a `.glb`) into a Hyperfy app file (`.hyp`), and reads a `.hyp` back as a draft thing. Written from Hyperfy's published [.hyp format doc](https://github.com/hyperfy-xyz/hyperfy/blob/main/docs/supported-files/hyp-format.md); no Hyperfy code is used (Hyperfy is GPL-3.0, this repo is MIT). Not part of the spec.

```sh
node packages/hyperfy/bin/hyp.ts to   thing.json walrus:<ref> model.glb out.hyp
node packages/hyperfy/bin/hyp.ts from in.hyp out-dir/
```

**Ours → Hyperfy.** Name, model, author and description go into the blueprint. Credit, licence and the record ref go into `props`, and a small script shows the credit over the model (editable as a text field). Only records others may reuse (`free`, `credit`, `share-alike`) are exported. glTF is Y-up in metres, same as Hyperfy, so size and up axis carry as they are. Other components, hints and vocab don't travel.

**Hyperfy → ours.** Name, description, author label and the model come across. Scripts, props and extra assets (emotes, avatars) don't: behaviour doesn't travel. A `.hyp` has no licence, so a thing read from one is `ask` (don't reuse) unless it was ours to begin with.
