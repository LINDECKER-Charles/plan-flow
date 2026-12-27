use chrono::Utc;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Invalid(&'static str),
    #[error(transparent)]
    Sql(#[from] rusqlite::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}
type Result<T> = std::result::Result<T, Error>;
fn check(valid: bool, message: &'static str) -> Result<()> {
    if valid {
        Ok(())
    } else {
        Err(Error::Invalid(message))
    }
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Document {
    pub id: String,
    pub rev: u64,
    pub kind: String,
    pub title: String,
    pub notes: String,
    pub scheduled_at: Option<String>,
    pub icon: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(
        default,
        skip_serializing,
        rename = "frozen",
        deserialize_with = "ignore_frozen"
    )]
    _legacy_frozen: Option<bool>,
    pub template_id: Option<String>,
    #[serde(deserialize_with = "read_steps")]
    pub steps: Vec<Step>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Step {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub proof_kind: String,
    pub fields: Vec<Field>,
    pub proof: String,
    #[serde(default)]
    pub phase: String,
    pub depends_on: Vec<String>,
    #[serde(default)]
    pub optional: bool,
    #[serde(default)]
    pub skipped: bool,
    pub done: bool,
    pub done_by: Option<String>,
    pub done_at: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Field {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub min: u32,
    pub max: Option<u32>,
    pub values: Vec<String>,
    #[serde(default, rename = "linkFrom", skip_serializing_if = "Option::is_none")]
    pub link_from: Option<String>,
}
#[derive(Debug, Serialize)]
pub struct HistoryEntry {
    pub rev: u64,
    pub actor: String,
    pub at: String,
    pub action: String,
}

fn ignore_frozen<'de, D: serde::Deserializer<'de>>(
    input: D,
) -> std::result::Result<Option<bool>, D::Error> {
    bool::deserialize(input).map(|_| None)
}

fn read_steps<'de, D: serde::Deserializer<'de>>(
    input: D,
) -> std::result::Result<Vec<Step>, D::Error> {
    let values = Vec::<serde_json::Value>::deserialize(input)?;
    let mut steps: Vec<Step> = Vec::with_capacity(values.len());
    for (index, mut value) in values.into_iter().enumerate() {
        // Only a missing key denotes the legacy sequence. An explicit [] is independent.
        if let Some(fields) = value.as_object_mut() {
            fields
                .entry("dependsOn")
                .or_insert_with(|| match steps.last() {
                    Some(previous) => serde_json::json!([previous.id]),
                    None => serde_json::json!([]),
                });
        }
        let mut step: Step = serde_json::from_value(value).map_err(serde::de::Error::custom)?;
        if step.phase.is_empty() {
            step.phase = if index == 0 && step.id == "04000000-0000-4000-8000-000000000004" {
                "preparation"
            } else {
                "publication"
            }
            .into();
        }
        steps.push(step);
    }
    Ok(steps)
}

impl Document {
    fn clear_template_metadata(&mut self) {
        if self.kind == "template" {
            self.tags.clear();
            self.icon = None;
        }
    }

    fn from_body(body: &str) -> Result<Self> {
        let mut doc: Self = serde_json::from_str(body)?;
        doc.clear_template_metadata();
        Ok(doc)
    }
}

mod graph;
mod links;
mod validation;
use validation::{nonempty, validate};
#[cfg(test)]
mod tests;
pub fn default_path() -> Result<PathBuf> {
    let (variable, directory) = if cfg!(feature = "test-edition") {
        ("PLAN_FLOW_TEST_DB", "PlanFlowTest")
    } else {
        ("PLAN_FLOW_DB", "PlanFlow")
    };
    if let Some(path) = std::env::var_os(variable).filter(|p| !p.is_empty()) {
        return Ok(path.into());
    }
    Ok(dirs::data_local_dir()
        .ok_or(Error::Invalid("Dossier local introuvable"))?
        .join(directory)
        .join("plan-flow.sqlite3"))
}
pub struct Store(Connection);
fn read(conn: &Connection, id: &str) -> Result<Option<Document>> {
    let json: Option<String> = conn
        .query_row("SELECT body FROM documents WHERE id=?", [id], |row| {
            row.get(0)
        })
        .optional()?;
    json.as_deref().map(Document::from_body).transpose()
}
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut conn = Connection::open(path)?;
        conn.busy_timeout(Duration::from_secs(5))?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let initial = tx.query_row(
            "SELECT COUNT(*) = 0 FROM sqlite_master WHERE type='table' AND name='documents'",
            [],
            |r| r.get::<_, bool>(0),
        )?;
        tx.execute_batch("CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS history(id TEXT,rev INTEGER,actor TEXT,at TEXT,action TEXT,body TEXT,PRIMARY KEY(id,rev));")?;
        if initial {
            let mut sample: Document = serde_json::from_str(include_str!("../starter.json"))?;
            let at = Utc::now().to_rfc3339();
            validate(&mut sample, None, "Plan Flow", &at)?;
            sample.rev = 1;
            let body = serde_json::to_string(&sample)?;
            tx.execute(
                "INSERT INTO documents VALUES (?,?)",
                params![sample.id, body],
            )?;
            tx.execute(
                "INSERT INTO history VALUES (?,1,'Plan Flow',?,'create',?)",
                params![sample.id, at, body],
            )?;
        }
        tx.commit()?;
        Ok(Self(conn))
    }
    pub fn list(&mut self) -> Result<Vec<Document>> {
        let mut stmt = self
            .0
            .prepare("SELECT body FROM documents ORDER BY rowid DESC")?;
        stmt.query_map([], |r| r.get::<_, String>(0))?
            .map(|s| Document::from_body(&s?))
            .collect()
    }
    pub fn history(&mut self, id: &str) -> Result<Vec<HistoryEntry>> {
        let mut stmt = self
            .0
            .prepare("SELECT rev,actor,at,action FROM history WHERE id=? ORDER BY rev DESC")?;
        Ok(stmt
            .query_map([id], |r| {
                Ok(HistoryEntry {
                    rev: r.get(0)?,
                    actor: r.get(1)?,
                    at: r.get(2)?,
                    action: r.get(3)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?)
    }
    pub fn save(&mut self, doc: Document, actor: &str) -> Result<Document> {
        check(nonempty(actor), "Auteur obligatoire")?;
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let saved = Self::save_in(&tx, doc, actor, false)?;
        tx.commit()?;
        Ok(saved)
    }

    pub fn save_batch(&mut self, docs: Vec<Document>, actor: &str) -> Result<Vec<Document>> {
        check(nonempty(actor), "Auteur obligatoire")?;
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut saved = Vec::with_capacity(docs.len());
        let mut ids = std::collections::HashSet::new();
        for doc in docs {
            check(ids.insert(doc.id.clone()), "Document en double dans le lot")?;
            saved.push(Self::save_in(&tx, doc, actor, true)?);
        }
        tx.commit()?;
        Ok(saved)
    }

    fn save_in(
        tx: &rusqlite::Transaction<'_>,
        mut doc: Document,
        actor: &str,
        allow_relink: bool,
    ) -> Result<Document> {
        let previous = read(tx, &doc.id)?;
        let action = if let Some(old) = &previous {
            check(old.rev == doc.rev, "Conflit de révision")?;

            check(
                old.kind == doc.kind
                    && (old.template_id == doc.template_id
                        || (allow_relink
                            && doc.kind == "publication"
                            && doc.template_id.is_some())),
                "Origine ou type modifié",
            )?;
            "update"
        } else {
            check(
                doc.rev == 0
                    && tx.query_row(
                        "SELECT COUNT(*) = 0 FROM history WHERE id=?",
                        [&doc.id],
                        |r| r.get::<_, bool>(0),
                    )?,
                "Document supprimé ou révision invalide",
            )?;
            "create"
        };
        if let Some(source) = &doc.template_id
            && previous
                .as_ref()
                .is_none_or(|old| old.template_id != doc.template_id)
        {
            check(
                read(tx, source)?.is_some_and(|s| s.kind == "template"),
                "Modèle introuvable",
            )?;
        }
        let at = Utc::now().to_rfc3339();
        validate(&mut doc, previous.as_ref(), actor, &at)?;
        doc.rev += 1;
        let body = serde_json::to_string(&doc)?;
        tx.execute(
            "INSERT INTO documents VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
            params![doc.id, body],
        )?;
        tx.execute(
            "INSERT INTO history VALUES (?,?,?,?,?,?)",
            params![doc.id, doc.rev, actor, at, action, body],
        )?;
        Ok(doc)
    }
    pub fn delete(&mut self, id: &str, rev: u64, actor: &str) -> Result<()> {
        check(nonempty(actor), "Auteur obligatoire")?;
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        check(
            read(&tx, id)?.is_some_and(|d| d.rev == rev),
            "Conflit de révision ou document absent",
        )?;
        tx.execute("DELETE FROM documents WHERE id=?", [id])?;
        tx.execute(
            "INSERT INTO history VALUES (?,?,?,?,'delete',NULL)",
            params![id, rev + 1, actor, Utc::now().to_rfc3339()],
        )?;
        tx.commit()?;
        Ok(())
    }
    pub fn instantiate(&mut self, id: &str, actor: &str) -> Result<Document> {
        let mut doc = read(&self.0, id)?.ok_or(Error::Invalid("Modèle absent"))?;
        check(doc.kind == "template", "Modèle attendu")?;
        doc.template_id = Some(doc.id);
        doc.id = uuid::Uuid::new_v4().to_string();
        doc.rev = 0;
        doc.kind = "publication".into();

        self.save(doc, actor)
    }
}
