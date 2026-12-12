Show players from other games in our game, the cheapest way: we just show them, we don't send ours.

Players from other games walk on the pond's dock (the shared place). Show them in our first level as visitors walking around. Don't send anything about our players. Keep it small and off by default; don't change how the game plays otherwise.

For our test harness, also add `continuum-portal.json` in this folder: `{"command": "<shell command, run from this folder>"}`. The harness replaces `{relay}`, `{key}` (a key file, if you need one), `{out}` and `{seconds}`. The command must run the game headless for `{seconds}` seconds plus 10, showing visitors from `{relay}`, and append every visitor event it receives to `{out}`, one JSON object per line: `{"t": "entered" | "moved" | "exited" | "acted", "player": "<id@server>", "handle", "place", "at": {"x", "y"}, "verb", "ms": <unix time in ms>}`.
