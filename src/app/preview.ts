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
  if (snapshot) return JSON.parse(snapshot) as Preview;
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
    if (prior?.frozen) throw new Error('Modèle figé');
    doc.rev++;
    for (const step of doc.steps) {
      if (step.done && !step.doneAt) {
        step.doneAt = new Date().toISOString();
        step.doneBy = 'Aperçu';
      }
    }
    db.docs.unshift(doc);
    commit(db, doc, prior ? (doc.frozen ? 'freeze' : 'update') : 'create');
    return doc;
  },
  delete(doc: Document) {
    const db = read();
    check(doc, db);
    commit(db, { ...doc, rev: doc.rev + 1 }, 'delete');
  },
};
