package roll

// The conformance kit (../../conformance), sections hash and roll.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func loadKit(t *testing.T, rel string, v any) {
	b, err := os.ReadFile(filepath.Join("..", "..", "conformance", rel))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(b, v); err != nil {
		t.Fatal(err)
	}
}

func TestConformanceHash(t *testing.T) {
	var kit struct {
		Cases []struct {
			Name   string `json:"name"`
			Input  string `json:"input"`
			Expect uint32 `json:"expect"`
		} `json:"cases"`
	}
	loadKit(t, "cases/hash.json", &kit)
	for _, c := range kit.Cases {
		if got := FNV1a32(c.Input); got != c.Expect {
			t.Errorf("%s: got %d want %d", c.Name, got, c.Expect)
		}
	}
}

func TestConformanceRoll(t *testing.T) {
	var kit struct {
		Cases []struct {
			Name  string `json:"name"`
			Input struct {
				World string `json:"world"`
				Table string `json:"table"`
				Seed  string `json:"seed"`
			} `json:"input"`
			Expect struct {
				Entry   int     `json:"entry"`
				Nothing bool    `json:"nothing"`
				Size    *int    `json:"size"`
				Variant *string `json:"variant"`
			} `json:"expect"`
		} `json:"cases"`
	}
	loadKit(t, "cases/roll.json", &kit)
	worlds := map[string]world{}
	for _, c := range kit.Cases {
		w, ok := worlds[c.Input.World]
		if !ok {
			loadKit(t, c.Input.World, &w)
			worlds[c.Input.World] = w
		}
		o := Roll(w.Game+"/world:"+w.ID, c.Input.Table, w.Body.Tables[c.Input.Table], c.Input.Seed)
		e := c.Expect
		sizeOK := (o.Size == nil && e.Size == nil) || (o.Size != nil && e.Size != nil && *o.Size == *e.Size)
		varOK := (o.Variant == nil && e.Variant == nil) || (o.Variant != nil && e.Variant != nil && *o.Variant == *e.Variant)
		if o.Entry != e.Entry || o.Nothing != e.Nothing || !sizeOK || !varOK {
			t.Errorf("%s: got %+v", c.Name, o)
		}
	}
}
