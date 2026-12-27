use plan_flow_core::{Document, Store, default_path};
use serde_json::{Value, json};
use std::{
    env,
    io::{self, Read},
    path::PathBuf,
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const USAGE: &str = "plan-flow-cli [--db PATH] [--actor NAME] list|due [YYYY-MM-DDTHH:mm]|get ID|history ID|save|save-batch|instantiate ID|delete ID REV|complete ID REV STEP|skip ID REV STEP|reopen ID REV STEP";

fn input() -> Result<String> {
    let mut body = String::new();
    io::stdin().read_to_string(&mut body)?;
    Ok(body)
}
fn run() -> Result<Value> {
    let mut args = env::args().skip(1).peekable();
    let mut path = None;
    let mut actor = String::from("cli");
    while let Some(flag) = args.peek().filter(|s| s.starts_with("--")).cloned() {
        args.next();
        match flag.as_str() {
            "--db" => path = Some(PathBuf::from(args.next().ok_or(USAGE)?)),
            "--actor" => actor = args.next().ok_or(USAGE)?,
            "--help" => return Ok(json!({"usage":USAGE})),
            _ => return Err(USAGE.into()),
        }
    }
    let arguments = args.collect::<Vec<_>>();
    let mut db = Store::open(&match path {
        Some(p) => p,
        None => default_path()?,
    })?;
    let get = |store: &mut Store, id: &str| -> Result<Document> {
        store
            .list()?
            .into_iter()
            .find(|doc| doc.id == id)
            .ok_or_else(|| "Document absent".into())
    };
    match arguments
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        ["list"] => Ok(json!(db.list()?)),
        ["due"] | ["due", _] => {
            let cutoff = match arguments.get(1) {
                Some(date) if date.len() == 16 => {
                    chrono::NaiveDateTime::parse_from_str(date, "%Y-%m-%dT%H:%M")?
                }
                Some(_) => return Err(USAGE.into()),
                None => chrono::Local::now().naive_local(),
            };
            let mut due = Vec::new();
            for doc in db.list()? {
                if doc.kind == "publication"
                    && (doc.steps.is_empty() || doc.steps.iter().any(|s| !s.done && !s.skipped))
                    && let Some(date) = &doc.scheduled_at
                    && chrono::NaiveDateTime::parse_from_str(date, "%Y-%m-%dT%H:%M")? <= cutoff
                {
                    due.push(doc);
                }
            }
            due.sort_by(|a, b| a.scheduled_at.cmp(&b.scheduled_at));
            Ok(json!(due))
        }
        ["get", id] => Ok(json!(get(&mut db, id)?)),
        ["history", id] => Ok(json!(db.history(id)?)),
        ["save"] => Ok(json!(db.save(serde_json::from_str(&input()?)?, &actor)?)),
        ["save-batch"] => Ok(json!(
            db.save_batch(serde_json::from_str(&input()?)?, &actor)?
        )),
        ["instantiate", id] => Ok(json!(db.instantiate(id, &actor)?)),
        ["delete", id, rev] => {
            db.delete(id, rev.parse()?, &actor)?;
            Ok(json!({"deleted":id}))
        }
        [action @ ("complete" | "skip" | "reopen"), id, rev, step_id] => {
            let mut doc = get(&mut db, id)?;
            if doc.rev != rev.parse::<u64>()? {
                return Err("Conflit de révision".into());
            }
            if *action == "reopen" {
                doc.reopen(step_id)?;
            } else {
                let step = doc
                    .steps
                    .iter_mut()
                    .find(|s| s.id == *step_id)
                    .ok_or("Étape absente")?;
                if *action == "complete" {
                    if step.phase == "publication" {
                        step.proof = serde_json::from_str(&input()?)?;
                    }
                    step.done = true;
                    step.skipped = false;
                } else {
                    if step.done {
                        return Err("Rouvrir l’étape avant de la passer".into());
                    }
                    step.skipped = true;
                }
            }
            Ok(json!(db.save(doc, &actor)?))
        }
        _ => Err(USAGE.into()),
    }
}
fn main() {
    match run() {
        Ok(output) => println!("{output}"),
        Err(error) => {
            eprintln!("{}", json!({"error":error.to_string()}));
            std::process::exit(1);
        }
    }
}
