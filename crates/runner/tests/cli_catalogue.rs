use serde_json::Value;

fn committed() -> Value {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../apps/web/src/generated/cli-catalogue.json"
    );
    let text = std::fs::read_to_string(path).expect("read the committed CLI catalogue");
    serde_json::from_str(&text).expect("parse the committed CLI catalogue")
}

#[test]
fn committed_web_catalogue_matches_the_binary() {
    assert_eq!(
        committed(),
        intentra_runner::cli::catalog::tree(),
        "regenerate apps/web/src/generated/cli-catalogue.json with scripts/cli-catalogue.sh"
    );
}
