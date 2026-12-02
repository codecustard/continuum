# Spec graph

`graph.json` maps Continuum: each concept (a roll, a take-out, a world) linked to

- the **doc sections** that define it (`docs/roll.md#outcome-tables`),
- the **code** that implements it (file + exported name),
- the **tests** and **conformance sections** that check it,
- the concepts it's **built on**,

plus every **implementation** and which conformance sections it passes.

It's for agents and people changing the repo: look up what a change touches before making it, and let CI catch docs, code and checks drifting apart.

## Ask what a change touches

```sh
node spec/impact.ts roll                         # a concept
node spec/impact.ts packages/world/src/roll.ts   # a file or folder
node spec/impact.ts witnessMessage               # a function or type
node spec/impact.ts docs/world.md#doors          # a doc section
node spec/impact.ts --list                       # every concept
```

It prints the linked docs, code and tests, the concepts built on top, the implementations that must still pass, and the commands to run. Paste the output into your pull request.

## What CI checks (`node spec/check.ts`)

- every doc section in the graph exists (GitHub heading anchors)
- every code symbol is still defined in its file
- every test path exists
- every conformance section on disk belongs to a concept, and every section the graph names has a cases file
- every implementation's runner exists and runs the sections it claims
- the "who passes what" table in `conformance/README.md` matches the graph (`node spec/check.ts --fix` rewrites it)

## When to edit the graph

- You renamed a heading, function or test: update the link, or CI fails.
- You added a concept to the spec: add a node with its docs, code, tests and `depends_on`.
- You added a conformance section: link it to a concept and to each implementation that passes it.
- A port passes a new section: add it to that implementation's `sections`, then run `node spec/check.ts --fix`.
