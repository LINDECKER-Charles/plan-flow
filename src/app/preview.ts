// Browser-only workspace for design and interaction tests. No connection to SQLite.
import { containsLink } from './editor/editor-state';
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
      doc.icon = doc.kind === 'publication' ? (doc.icon ?? null) : null;
      doc.tags = doc.kind === 'publication' ? (doc.tags ?? []) : [];
      for (const [index, step] of doc.steps.entries()) {
        step.phase ??=
          index === 0 && step.id === '04000000-0000-4000-8000-000000000004'
            ? 'preparation'
            : 'publication';
        step.dependsOn ??= index ? [doc.steps[index - 1]!.id] : [];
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

// Same local drafting behavior as the desktop store. No platform is contacted.
export function fillLinks(doc: Document, previous?: Document) {
  for (const step of doc.steps) {
    if (step.skipped || (step.done && previous?.steps.some((s) => s.id === step.id && s.done)))
      continue;
    for (const field of step.fields) {
      if (!field.linkFrom) continue;
      const source = doc.steps.find((s) => s.id === field.linkFrom);
      if (!source?.done || !source.proof) continue;
      const link = source.proof;
      if (field.values.some((text) => containsLink(text, link))) continue;
      const old = previous?.steps.find((s) => s.id === field.linkFrom)?.proof;
      const slot = field.values.findIndex((v) => !v.trim() || v === old);
      if (slot >= 0) field.values[slot] = link;
      else if (!field.values.length) field.values.push(link);
      else if (field.kind === 'text') field.values[0] += '\n\n' + link;
      else if (field.max === null || field.values.length < field.max) field.values.push(link);
      else if (step.done) throw new Error('Le champ de lien doit contenir l’URL de l’étape source');
    }
  }
}

export const preview = {
  list: () => read().docs,
  history: (id: string) => read().log[id] ?? [],
  save(source: Document) {
    const doc = structuredClone(source);
    const db = read();
    const prior = check(doc, db);
    fillLinks(doc, prior);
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
