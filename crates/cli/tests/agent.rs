use serde_json::{Value, json};
use std::{
    io::Write,
    process::{Command, Stdio},
};
#[test]
fn agent_roundtrip() -> Result<(), Box<dyn std::error::Error>> {
    let db = std::env::temp_dir().join(format!("plan-flow-cli-{}.sqlite3", std::process::id()));
    let run = |args: &[&str], input: Value| -> Result<Value, Box<dyn std::error::Error>> {
        let mut child = Command::new(env!("CARGO_BIN_EXE_plan-flow-cli"))
            .arg("--db")
            .arg(&db)
            .args(["--actor", "Claude"])
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        if !input.is_null()
            && let Some(mut stdin) = child.stdin.take()
        {
            stdin.write_all(input.to_string().as_bytes())?;
        }
        let output = child.wait_with_output()?;
        if !output.status.success() {
            return Err(String::from_utf8(output.stderr)?.into());
        }
        Ok(serde_json::from_slice(&output.stdout)?)
    };
    let mut doc = json!({"id":"p","rev":0,"kind":"publication","title":"Test","notes":"","scheduledAt":"2026-12-27T14:30","frozen":false,"steps":[{"id":"a","title":"Annonce","channel":"other","proofKind":"text","fields":[],"proof":"","done":false}]});
    for (id, date) in [("p", "2026-12-27T14:30"), ("q", "2026-12-27T14:35")] {
        doc["id"] = json!(id);
        doc["scheduledAt"] = json!(date);
        run(&["save"], doc.clone())?;
    }
    let due = run(&["due", "2026-12-27T14:35"], Value::Null)?;
    assert_eq!(due[0]["id"], "p");
    assert_eq!(due[1]["id"], "q");
    assert_eq!(
        run(&["complete", "p", "1", "a"], json!("référence"))?["steps"][0]["doneBy"],
        "Claude"
    );
    assert_eq!(run(&["due", "2026-12-27T14:30"], Value::Null)?, json!([]));
    assert!(run(&["reopen", "p", "1", "a"], Value::Null).is_err());
    assert_eq!(
        run(&["reopen", "p", "2", "a"], Value::Null)?["steps"][0]["done"],
        false
    );
    assert!(run(&["skip", "q", "1", "a"], Value::Null).is_err());
    let mut optional = run(&["get", "q"], Value::Null)?;
    optional["steps"][0]["optional"] = json!(true);
    run(&["save"], optional)?;
    let skipped = run(&["skip", "q", "2", "a"], Value::Null)?;
    assert_eq!(skipped["steps"][0]["doneBy"], "Claude");
    assert_eq!(skipped["steps"][0]["done"], false);
    assert_eq!(skipped["steps"][0]["skipped"], true);
    assert_eq!(
        run(&["due", "2026-12-27T14:35"], Value::Null)?
            .as_array()
            .unwrap()
            .len(),
        1
    );
    let reopened = run(&["reopen", "q", "3", "a"], Value::Null)?;
    assert_eq!(reopened["steps"][0]["skipped"], false);
    assert!(reopened["steps"][0]["doneAt"].is_null());
    let batch = run(
        &["save-batch"],
        json!([
            {"id":"model","rev":0,"kind":"template","title":"Modèle","notes":"","steps":[]},
            {"id":"r","rev":0,"kind":"publication","title":"Test","notes":"","templateId":"model","steps":[
                {"id":"a","title":"Préparation","channel":"other","phase":"preparation","proofKind":"url","fields":[],"proof":"","done":false},
                {"id":"b","title":"Annonce","channel":"other","proofKind":"text","fields":[],"proof":"","done":false},
                {"id":"c","title":"Indépendante","channel":"other","proofKind":"text","fields":[],"proof":"référence","dependsOn":[],"done":true}
            ]}
        ]),
    )?;
    assert_eq!(batch[0]["id"], "model");
    assert_eq!(batch[1]["steps"][1]["dependsOn"], json!(["a"]));
    let prepared = run(&["complete", "r", "1", "a"], Value::Null)?;
    assert_eq!(prepared["steps"][0]["proof"], "");
    assert_eq!(prepared["steps"][0]["done"], true);
    assert!(run(&["complete", "r", "2", "b"], Value::Null).is_err());
    run(&["complete", "r", "2", "b"], json!("preuve"))?;
    let reopened = run(&["reopen", "r", "3", "a"], Value::Null)?;
    assert_eq!(reopened["steps"][1]["done"], false);
    assert_eq!(reopened["steps"][1]["proof"], "preuve");
    assert_eq!(reopened["steps"][2], batch[1]["steps"][2]);
    std::fs::remove_file(db)?;
    Ok(())
}
