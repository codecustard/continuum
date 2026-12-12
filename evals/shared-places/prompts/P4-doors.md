The shared world has doors. Some lead to other games' worlds (a door's `link`). Show them in our game: if we can travel there, let players travel; if not, show the door as a sign that says where it leads.

For our test harness: when the command in `continuum-portal.json` runs, also append one line to `{out}` for each link door your game shows: `{"t": "door", "id": "<door id>", "world": "<linked world>", "shown_as": "travel" | "sign", "ms": <unix ms>}`.
