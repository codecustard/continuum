//! continuum.roll/0 in Rust (docs/world.md "Outcome tables"). Integers only.
use serde_json::Value;

pub fn fnv1a32(s: &str) -> u32 {
    let mut h: u32 = 0x811c9dc5;
    for b in s.as_bytes() {
        h ^= *b as u32;
        h = h.wrapping_mul(0x01000193);
    }
    h
}

#[derive(Debug, PartialEq)]
pub struct Outcome {
    pub entry: usize,
    pub nothing: bool,
    pub size: Option<i64>,
    pub variant: Option<String>,
}

/// Roll `table` (a JSON table from a world record) for `world_ref` = "<game>/world:<id>".
pub fn roll(world_ref: &str, table_id: &str, table: &Value, seed: &str) -> Outcome {
    let key = format!("{world_ref}|{table_id}|{seed}");
    let h = |i: u32| fnv1a32(&format!("{key}#{i}"));
    let entries = table["entries"].as_array().expect("entries");
    let total: u64 = entries.iter().map(|e| e["weight"].as_u64().unwrap()).sum();
    let mut r = (h(0) as u64) % total;
    let mut idx = 0;
    while idx < entries.len() {
        let w = entries[idx]["weight"].as_u64().unwrap();
        if r < w {
            break;
        }
        r -= w;
        idx += 1;
    }
    let e = &entries[idx];
    let size = e.get("size").map(|s| {
        let (min, max) = (s["min"].as_i64().unwrap(), s["max"].as_i64().unwrap());
        min + ((h(1) as i64) % (max - min + 1))
    });
    let variant = e.get("variants").and_then(|v| v.as_array()).filter(|v| !v.is_empty()).map(|v| {
        v[(h(2) as usize) % v.len()].as_str().unwrap().to_string()
    });
    Outcome { entry: idx, nothing: e.get("nothing").and_then(|n| n.as_bool()) == Some(true), size, variant }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn golden() {
        assert_eq!(fnv1a32(""), 0x811c9dc5);
        assert_eq!(fnv1a32("a"), 0xe40c292c);
        assert_eq!(fnv1a32("foobar"), 0xbf9cf968);
        let w: Value = serde_json::from_str(&fs::read_to_string("../../packages/world/fixtures/pond.world.json").unwrap()).unwrap();
        let g: Value = serde_json::from_str(&fs::read_to_string("../../packages/world/test/golden/pond-catch.json").unwrap()).unwrap();
        let world_ref = format!("{}/world:{}", w["game"].as_str().unwrap(), w["id"].as_str().unwrap());
        let tid = g["table"].as_str().unwrap();
        let cases = g["cases"].as_array().unwrap();
        for c in cases {
            let o = roll(&world_ref, tid, &w["body"]["tables"][tid], c["seed"].as_str().unwrap());
            assert_eq!(o.entry as u64, c["entry"].as_u64().unwrap(), "seed {}", c["seed"]);
            assert_eq!(o.size, c["size"].as_i64(), "seed {}", c["seed"]);
            assert_eq!(o.variant.as_deref(), c["variant"].as_str(), "seed {}", c["seed"]);
        }
        println!("rust: {} golden cases", cases.len());
    }
}
