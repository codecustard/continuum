Players from other games now visit our dock, and ours visit theirs. Make sure it looks right both ways.

Visitors should stand where they really are in our view (Pixel Hop is a side-scroller, other games are top-down or 3D), and ours should show up right in theirs. The dock and the pond should look like what the world record says they are. Also write `continuum-places.json` here: for each room of the shared world your game draws, what it draws it as: `[{"id": "<room id>", "setting": "outdoor" | "indoor" | "underground" | "water", "lit": true | false}]`.

Keep `continuum-portal.json` (its `command` and `capture`) working (it's how we test).
