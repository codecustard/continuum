package roll

import (
	"encoding/json"
	"os"
	"testing"
)

type world struct {
	Game string `json:"game"`
	ID   string `json:"id"`
	Body struct {
		Tables map[string]Table `json:"tables"`
	} `json:"body"`
}

type golden struct {
	Table string `json:"table"`
	Cases []struct {
		Seed    string  `json:"seed"`
		Entry   int     `json:"entry"`
		Size    *int    `json:"size"`
		Variant *string `json:"variant"`
	} `json:"cases"`
}

func load(t *testing.T, p string, v any) {
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(b, v); err != nil {
		t.Fatal(err)
	}
}

func TestGolden(t *testing.T) {
	var w world
	var g golden
	load(t, "../../packages/world/fixtures/pond.world.json", &w)
	load(t, "../../packages/world/test/golden/pond-catch.json", &g)
	if FNV1a32("") != 0x811c9dc5 || FNV1a32("a") != 0xe40c292c || FNV1a32("foobar") != 0xbf9cf968 {
		t.Fatal("fnv vectors")
	}
	ref := w.Game + "/world:" + w.ID
	for _, c := range g.Cases {
		o := Roll(ref, g.Table, w.Body.Tables[g.Table], c.Seed)
		if o.Entry != c.Entry || (o.Size == nil) != (c.Size == nil) || (o.Size != nil && *o.Size != *c.Size) ||
			(o.Variant == nil) != (c.Variant == nil) || (o.Variant != nil && *o.Variant != *c.Variant) {
			t.Errorf("seed %q: got %+v", c.Seed, o)
		}
	}
	t.Logf("go: %d golden cases", len(g.Cases))
}
