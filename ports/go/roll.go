// Package roll is continuum.roll/0 in Go (docs/world.md "Outcome tables"). Integers only.
package roll

import "strconv"

func FNV1a32(s string) uint32 {
	h := uint32(0x811c9dc5)
	for _, b := range []byte(s) {
		h ^= uint32(b)
		h *= 0x01000193
	}
	return h
}

type Size struct {
	Min  int    `json:"min"`
	Max  int    `json:"max"`
	Unit string `json:"unit"`
}

type Entry struct {
	Weight   int      `json:"weight"`
	Nothing  bool     `json:"nothing"`
	Size     *Size    `json:"size"`
	Variants []string `json:"variants"`
}

type Table struct {
	Entries []Entry `json:"entries"`
}

type Outcome struct {
	Entry   int
	Nothing bool
	Size    *int
	Variant *string
}

func Roll(worldRef, tableID string, t Table, seed string) Outcome {
	key := worldRef + "|" + tableID + "|" + seed
	h := func(i int) uint32 { return FNV1a32(key + "#" + strconv.Itoa(i)) }
	total := 0
	for _, e := range t.Entries {
		total += e.Weight
	}
	r := int(h(0) % uint32(total))
	idx := 0
	for ; idx < len(t.Entries); idx++ {
		if r < t.Entries[idx].Weight {
			break
		}
		r -= t.Entries[idx].Weight
	}
	e := t.Entries[idx]
	o := Outcome{Entry: idx, Nothing: e.Nothing}
	if e.Size != nil {
		v := e.Size.Min + int(h(1)%uint32(e.Size.Max-e.Size.Min+1))
		o.Size = &v
	}
	if len(e.Variants) > 0 {
		v := e.Variants[h(2)%uint32(len(e.Variants))]
		o.Variant = &v
	}
	return o
}
