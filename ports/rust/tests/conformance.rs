//! The conformance kit (../../conformance), sections hash and roll.
use continuum_roll::{fnv1a32, roll};
use serde_json::Value;
use std::path::PathBuf;

fn kit() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../conformance")
}

fn load(rel: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(kit().join(rel)).unwrap()).unwrap()
}

#[test]
fn hash() {
    for c in load("cases/hash.json")["cases"].as_array().unwrap() {
        assert_eq!(fnv1a32(c["input"].as_str().unwrap()) as u64, c["expect"].as_u64().unwrap(), "{}", c["name"]);
    }
}

#[test]
fn roll_cases() {
    for c in load("cases/roll.json")["cases"].as_array().unwrap() {
        let w = load(c["input"]["world"].as_str().unwrap());
        let world_ref = format!("{}/world:{}", w["game"].as_str().unwrap(), w["id"].as_str().unwrap());
        let table_id = c["input"]["table"].as_str().unwrap();
        let o = roll(&world_ref, table_id, &w["body"]["tables"][table_id], c["input"]["seed"].as_str().unwrap());
        let e = &c["expect"];
        assert_eq!(o.entry as u64, e["entry"].as_u64().unwrap(), "{}", c["name"]);
        assert_eq!(o.nothing, e["nothing"].as_bool().unwrap(), "{}", c["name"]);
        assert_eq!(o.size, e["size"].as_i64(), "{}", c["name"]);
        assert_eq!(o.variant.as_deref(), e["variant"].as_str(), "{}", c["name"]);
    }
}
