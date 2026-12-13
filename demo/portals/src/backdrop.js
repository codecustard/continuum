// Which backdrop to draw for a place. The reading (what the place says it is) is the shared library's
// meaning() (packages/world, same in Godot/C++/C#); this file only picks the demo's own pictures for it.
import { meaning } from '@continuum/world';

/** { stage: 'outdoors'|'indoors'|'underground'|'underwater'|'space', details: {rails, lanterns, crystals, water}, night, meaning } */
export function backdropOf(place, world) {
  const m = meaning(place, world);
  const has = (p) => m.props.includes(p);
  const stage = m.setting === 'underground' ? 'underground'
    : m.setting === 'indoor' ? 'indoors'
    : m.setting === 'water' && has('underwater') ? 'underwater'
    : m.setting === 'space' ? 'space'
    : 'outdoors'; // outdoor, sky, open water (pools are drawn from its things), unknown: the demo's default
  return { stage, details: { rails: has('rails'), lanterns: has('lanterns'), crystals: has('crystals'), water: has('water') }, night: m.night, meaning: m };
}
