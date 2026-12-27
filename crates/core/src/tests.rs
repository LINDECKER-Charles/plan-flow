use super::*;
fn store() -> Result<Store> {
    Store::open(Path::new(":memory:"))
}
fn publication() -> Result<Document> {
    Ok(serde_json::from_value(serde_json::json!({
    "id":"p","rev":0,"kind":"publication","title":"Test","notes":"","frozen":false,
    "steps":[{"id":"a","title":"A","channel":"other","proofKind":"url","fields":[
    {"id":"link","label":"Lien","kind":"url","min":1,"max":1,"values":[]}],"proof":"","done":false},
    {"id":"b","title":"B","channel":"nexus","proofKind":"text","fields":[],"proof":"ok","done":false}]
    }))?)
}
#[test]
fn ordering_and_evidence() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    doc.steps[1].done = true;
    assert!(db.save(doc.clone(), "agent").is_err());
    doc.steps[0].done = true;
    doc.steps[0].proof = "https://example.org".into();
    assert!(db.save(doc.clone(), "agent").is_err());
    doc.steps[0].fields[0].values = vec!["javascript:bad".into()];
    assert!(db.save(doc.clone(), "agent").is_err());
    doc.steps[0].fields[0].values = vec!["https://example.org".into()];
    doc.steps[0].done_by = Some("fake".into());
    let mut saved = db.save(doc, "agent")?;
    assert_eq!(saved.steps[0].done_by.as_deref(), Some("agent"));
    saved.steps[0].done = false;
    assert!(db.save(saved.clone(), "agent").is_err());
    saved.steps[1].done = false;
    let reopened = db.save(saved, "editor")?;
    assert!(
        reopened
            .steps
            .iter()
            .all(|s| s.done_by.is_none() && s.done_at.is_none())
    );
    assert_eq!(db.history("p")?.len(), 2);
    Ok(())
}
#[test]
fn editable_and_independent() -> Result<()> {
    let mut db = store()?;
    let mut source = db.list()?.remove(0);
    source.icon = Some("/folder/test.png".into());
    source.tags = vec![" Été ".into(), "été".into(), "".into()];
    source = db.save(source, "editor")?;
    assert!(source.tags.is_empty());
    assert!(source.icon.is_none());
    let mut legacy = serde_json::to_value(&source)?;
    legacy["frozen"] = true.into();
    legacy["icon"] = "/folder/legacy.png".into();
    legacy["tags"] = serde_json::json!(["Ancien"]);
    for step in legacy["steps"].as_array_mut().unwrap() {
        for key in ["phase", "optional", "skipped", "dependsOn"] {
            step.as_object_mut().unwrap().remove(key);
        }
    }
    db.0.execute("UPDATE documents SET body=?", [legacy.to_string()])?;
    assert_eq!(db.list()?, vec![source.clone()]);
    assert!(serde_json::to_value(&source)?.get("frozen").is_none());
    let mut copy = db.instantiate(&source.id, "agent")?;
    assert_eq!(copy.icon, source.icon);
    assert_eq!(copy.tags, source.tags);
    source.steps.clear();
    source.icon = None;
    let source = db.save(source, "editor")?;
    assert!(db.instantiate(&source.id, "agent")?.steps.is_empty());
    assert_eq!(read(&db.0, &copy.id)?, Some(copy.clone()));
    db.delete(&source.id, source.rev, "editor")?;
    copy.title = "Custom".into();
    copy.icon = Some("/folder/test.png".into());
    copy.tags = vec![" Été ".into(), "été".into(), "".into()];
    let copy = db.save(copy, "editor")?;
    assert_eq!(copy.rev, 2);
    assert_eq!(copy.tags, ["Été"]);
    assert_eq!(copy.icon.as_deref(), Some("/folder/test.png"));
    Ok(())
}
#[test]
fn concurrent_clients() -> Result<()> {
    let path = std::env::temp_dir().join(format!("plan-flow-{}.sqlite3", uuid::Uuid::new_v4()));
    {
        let mut first = Store::open(&path)?;
        let mut second = Store::open(&path)?;
        let source = first.list()?.remove(0);
        first.delete(&source.id, 1, "user")?;
        assert!(Store::open(&path)?.list()?.is_empty());
        let doc = first.save(publication()?, "user")?;
        second.save(doc.clone(), "agent")?;
        assert!(first.save(doc, "user").is_err());
        assert!(first.delete("p", 1, "user").is_err());
        assert_eq!(first.history("p")?[0].actor, "agent");
    }
    std::fs::remove_file(path)?;
    Ok(())
}
#[test]
fn invalid_inputs() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    doc.scheduled_at = Some("2026-02-29T22:00".into());
    assert!(db.save(doc.clone(), "user").is_err());
    doc.scheduled_at = None;
    doc.steps[0].fields[0].max = Some(0);
    assert!(db.save(doc.clone(), "user").is_err());
    doc.steps[0].fields[0].max = Some(1);
    doc.steps[0].fields[0].values = vec!["a".into(), "b".into()];
    assert!(db.save(doc.clone(), "user").is_err());
    assert!(db.history("p")?.is_empty());
    Ok(())
}

#[test]
fn media_and_public_proof() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    doc.steps[0].fields[0].kind = "image".into();
    doc.steps[0].fields[0].values = vec!["relative.png".into()];
    doc = db.save(doc, "agent")?;
    doc.steps[0].done = true;
    doc.steps[0].proof = "https://example.org".into();
    assert!(db.save(doc.clone(), "agent").is_err());
    doc.steps[0].fields[0].values = vec![r"C:\Images\test.PNG".into()];
    for invalid in [
        "http://localhost",
        "https://127.0.0.1",
        "http://[::1]",
        "http://192.168.10.1",
        "https://10.0.0.1",
    ] {
        doc.steps[0].proof = invalid.into();
        assert!(db.save(doc.clone(), "agent").is_err());
    }
    doc.steps[0].proof = "https://example.org".into();
    db.save(doc, "agent")?;
    Ok(())
}
#[test]
fn phases_and_optional_evidence() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    doc.steps[1].phase = "preparation".into();
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.steps[0].phase = "preparation".into();
    doc.steps[0].optional = true;
    doc.steps[0].done = true;
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.steps[0].skipped = true;
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.steps[0].done = false;
    doc.steps[1].done = true;
    doc.icon = Some("relative.png".into());
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.tags = vec!["a".repeat(49)];
    doc.icon = None;
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.tags = (0..33).map(|i| i.to_string()).collect();
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.tags.clear();
    let saved = db.save(doc, "editor")?;
    assert_eq!(saved.steps[0].done_by.as_deref(), Some("editor"));
    assert!(saved.steps[0].done_at.is_some());
    Ok(())
}

#[test]
fn legacy_sequence_and_explicit_independence() -> Result<()> {
    let mut db = store()?;
    let doc = publication()?;
    assert!(doc.steps[0].depends_on.is_empty());
    assert_eq!(doc.steps[1].depends_on, ["a"]);
    let mut body = serde_json::to_value(doc)?;
    body["steps"][1]["dependsOn"] = serde_json::Value::Null;
    assert!(serde_json::from_value::<Document>(body.clone()).is_err());
    body["steps"][1]["dependsOn"] = serde_json::json!([]);
    body["steps"][1]["done"] = true.into();
    let mut doc = db.save(serde_json::from_value(body)?, "author")?;
    let at = doc.steps[1].done_at.clone();
    doc.steps.swap(0, 1);
    doc.steps[0].done_by = Some("fake".into());
    doc.steps[0].done_at = None;
    let saved = db.save(doc, "editor")?;
    assert_eq!(saved.steps[0].done_by.as_deref(), Some("author"));
    assert_eq!(saved.steps[0].done_at, at);
    assert_eq!(read(&db.0, "p")?, Some(saved));
    Ok(())
}

#[test]
fn reject_invalid_graphs_even_before_completion() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    doc.kind = "template".into();
    doc.steps[1].proof.clear();
    for invalid in [vec!["absent"], vec!["a", "a"], vec!["b"]] {
        doc.steps[1].depends_on = invalid.into_iter().map(str::to_owned).collect();
        assert!(db.save(doc.clone(), "editor").is_err());
    }
    doc.steps[1].depends_on = vec!["a".into()];
    doc.steps[0].depends_on = vec!["b".into()];
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.steps[1].depends_on.clear();
    doc.steps[0].phase = "preparation".into();
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.steps[0].phase = "publication".into();
    db.save(doc, "editor")?;
    Ok(())
}

#[test]
fn reopening_a_branch_preserves_independent_work() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    let step = |id: &str, parents: &[&str]| {
        let mut step = doc.steps[1].clone();
        step.id = id.into();
        step.done = true;
        step.depends_on = parents.iter().map(|id| (*id).into()).collect();
        step
    };
    doc.steps = vec![
        step("join", &["left", "right"]),
        step("left", &["root"]),
        step("root", &[]),
        step("right", &[]),
    ];
    doc.steps[1].optional = true;
    doc.steps[1].done = false;
    doc.steps[1].skipped = true;
    doc.steps[2].done = false;
    doc.steps[0].done = false;
    assert!(db.save(doc.clone(), "owner").is_err());
    doc.steps[2].done = true;
    doc.steps[0].done = true;
    let mut doc = db.save(doc, "owner")?;
    let right = doc.steps[3].clone();
    assert!(doc.reopen("absent").is_err());
    doc.reopen("root")?;
    let doc = db.save(doc, "editor")?;
    assert_eq!(doc.steps[3], right);
    for step in &doc.steps[..3] {
        assert!(!step.done && !step.skipped && step.done_by.is_none() && step.done_at.is_none());
        assert_eq!(step.proof, "ok");
    }
    Ok(())
}

#[test]
fn atomic_batch_checks_revision_and_relinking() -> Result<()> {
    let mut db = store()?;
    let mut template = publication()?;
    template.kind = "template".into();
    template.id = "model".into();
    template.steps[1].proof.clear();
    let mut doc = db.save(publication()?, "author")?;
    doc.template_id = Some(template.id.clone());
    let mut stale = doc.clone();
    stale.rev = 0;
    assert!(
        db.save_batch(vec![template.clone(), stale], "editor")
            .is_err()
    );
    assert!(db.history("model")?.is_empty());
    assert!(read(&db.0, "model")?.is_none());
    assert!(
        db.save_batch(vec![doc.clone(), template.clone()], "editor")
            .is_err()
    );
    let saved = db.save_batch(vec![template.clone(), doc], "editor")?;
    assert_eq!(saved[0].id, "model");
    assert_eq!(saved[1].rev, 2);
    assert_eq!(db.history("p")?[0].actor, "editor");
    assert_eq!(db.history("model")?[0].action, "create");
    let mut doc = saved[1].clone();
    template.id = "other".into();
    db.save(template, "editor")?;
    doc.template_id = Some("other".into());
    assert!(db.save(doc.clone(), "editor").is_err());
    for invalid in [None, Some("p".into()), Some("missing".into())] {
        doc.template_id = invalid;
        assert!(db.save_batch(vec![doc.clone()], "editor").is_err());
    }
    assert_eq!(read(&db.0, "p")?, Some(saved[1].clone()));
    assert_eq!(db.history("p")?.len(), 2);
    Ok(())
}

#[test]
fn preparation_keeps_legacy_proof_without_requiring_new_evidence() -> Result<()> {
    let mut db = store()?;
    let mut doc = publication()?;
    doc.steps[0].phase = "preparation".into();
    doc.steps[0].fields[0].values = vec!["https://example.org".into()];
    doc.steps[0].done = true;
    doc.steps[1].proof.clear();
    let mut doc = db.save(doc, "author")?;
    doc.steps[1].done = true;
    assert!(db.save(doc.clone(), "editor").is_err());
    doc.steps[1].done = false;
    doc.steps[0].proof = "https://example.org/legacy".into();
    let mut doc = db.save(doc, "author")?;
    doc.reopen("a")?;
    let mut doc = db.save(doc, "editor")?;
    doc.steps[0].done = true;
    let doc = db.save(doc, "editor")?;
    assert_eq!(doc.steps[0].proof, "https://example.org/legacy");
    assert_eq!(doc.steps[0].done_by.as_deref(), Some("editor"));
    Ok(())
}
