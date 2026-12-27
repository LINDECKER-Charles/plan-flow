// Browser-only workspace for design and interaction tests. No connection to SQLite.
import starter from '../../crates/core/starter.json';
import type { Document, HistoryEntry } from './model';

const key = 'plan-flow.preview.v1';
interface Preview {
  docs: Document[];
  log: Record<string, HistoryEntry[]>;
}
function read(): Preview {
  const snapshot = localStorage.getItem(key);
  if (snapshot) {
    const db = JSON.parse(snapshot) as Preview;
    for (const doc of db.docs) {
      Reflect.deleteProperty(doc, 'frozen');
      doc.icon ??= null;
      doc.tags ??= [];
      for (const [index, step] of doc.steps.entries()) {
        step.phase ??=
          index === 0 && step.id === '04000000-0000-4000-8000-000000000004'
            ? 'preparation'
            : 'publication';
        step.skipped ??= false;
        step.optional ??= false;
      }
    }
    return db;
  }
  return { docs: [{ ...(structuredClone(starter) as Document), rev: 1 }], log: {} };
}

function commit(db: Preview, doc: Document, action: string) {
  const event = { rev: doc.rev, actor: 'Aperçu', at: new Date().toISOString(), action };
  db.log[doc.id] = [event, ...(db.log[doc.id] ?? [])];
  localStorage.setItem(key, JSON.stringify(db));
}

function check(doc: Document, db: Preview) {
  const prior = db.docs.find((d) => d.id === doc.id);
  if ((prior?.rev ?? 0) !== doc.rev) throw new Error('Conflit de révision');
  db.docs = db.docs.filter((d) => d.id !== doc.id);
  return prior;
}

export const preview = {
  list: () => read().docs,
  history: (id: string) => read().log[id] ?? [],
  save(source: Document) {
    const doc = structuredClone(source);
    const db = read();
    const prior = check(doc, db);
    doc.rev++;
    for (const step of doc.steps) {
      if ((step.done || step.skipped) && !step.doneAt) {
        step.doneAt = new Date().toISOString();
        step.doneBy = 'Aperçu';
      }
    }
    db.docs.unshift(doc);
    commit(db, doc, prior ? 'update' : 'create');
    return doc;
  },
  delete(doc: Document) {
    const db = read();
    check(doc, db);
    commit(db, { ...doc, rev: doc.rev + 1 }, 'delete');
  },
};
