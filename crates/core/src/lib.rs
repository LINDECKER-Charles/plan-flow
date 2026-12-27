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
    pub frozen: bool,
    pub template_id: Option<String>,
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
}
#[derive(Debug, Serialize)]
pub struct HistoryEntry {
    pub rev: u64,
    pub actor: String,
    pub at: String,
    pub action: String,
}

mod validation;
use validation::{nonempty, validate};
#[cfg(test)]
mod tests;
pub fn default_path() -> Result<PathBuf> {
    if let Some(path) = std::env::var_os("PLAN_FLOW_DB").filter(|p| !p.is_empty()) {
        return Ok(path.into());
    }
    Ok(dirs::data_local_dir()
        .ok_or(Error::Invalid("Dossier local introuvable"))?
        .join("PlanFlow/plan-flow.sqlite3"))
}
pub struct Store(Connection);
fn read(conn: &Connection, id: &str) -> Result<Option<Document>> {
    let json: Option<String> = conn
        .query_row("SELECT body FROM documents WHERE id=?", [id], |row| {
            row.get(0)
        })
        .optional()?;
    json.map(|s| serde_json::from_str(&s))
        .transpose()
        .map_err(Error::from)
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
            .map(|s| Ok(serde_json::from_str(&s?)?))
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
    pub fn save(&mut self, mut doc: Document, actor: &str) -> Result<Document> {
        check(nonempty(actor), "Auteur obligatoire")?;
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let previous = read(&tx, &doc.id)?;
        let action = if let Some(old) = &previous {
            check(old.rev == doc.rev, "Conflit de révision")?;
            check(!old.frozen, "Modèle figé")?;
            check(
                old.kind == doc.kind && old.template_id == doc.template_id,
                "Origine ou type modifié",
            )?;
            if doc.frozen { "freeze" } else { "update" }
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
            if let Some(source) = &doc.template_id {
                check(
                    read(&tx, source)?.is_some_and(|s| s.frozen),
                    "Modèle figé introuvable",
                )?;
            }
            "create"
        };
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
        tx.commit()?;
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
        check(doc.frozen, "Modèle non figé")?;
        doc.template_id = Some(doc.id);
        doc.id = uuid::Uuid::new_v4().to_string();
        doc.rev = 0;
        doc.kind = "publication".into();
        doc.frozen = false;
        self.save(doc, actor)
    }
}
