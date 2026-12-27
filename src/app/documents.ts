import type { Document, Step } from './model';

export function empty(kind: Document['kind']): Document {
  const step: Step = {
    id: crypto.randomUUID(),
    title: kind === 'template' ? 'Première étape' : 'Publier',
    channel: 'other',
    proofKind: kind === 'template' ? 'text' : 'url',
    fields: [],
    proof: '',
    done: false,
    doneAt: null,
    doneBy: null,
  };
  return {
    id: crypto.randomUUID(),
    rev: 0,
    kind,
    title: '',
    notes: '',
    frozen: false,
    templateId: null,
    scheduledAt: null,
    steps: [step],
  };
}

export function duplicate(source: Document, kind: Document['kind']): Document {
  const copy = structuredClone(source);
  copy.id = crypto.randomUUID();
  copy.rev = 0;
  copy.kind = kind;
  copy.scheduledAt = null;
  copy.frozen = false;
  copy.templateId = kind === 'publication' && source.frozen ? source.id : null;
  copy.title = kind === source.kind ? source.title + ' (copie)' : '';
  for (const step of copy.steps) {
    step.done = false;
    step.doneBy = step.doneAt = null;
    step.proof = '';
  }
  return copy;
}

export function moveDate(source: Document, day: string): Document {
  return { ...source, scheduledAt: day + 'T' + (source.scheduledAt?.slice(11, 16) ?? '18:00') };
}

export function status(doc: Document) {
  if (doc.kind === 'template') return doc.frozen ? 'Figé' : 'Modifiable';
  if (doc.steps.length > 0 && doc.steps.every((s) => s.done)) return 'Terminée';
  if (!doc.scheduledAt) return 'Sans date';
  return doc.steps.some((s) => s.done) ? 'En cours' : 'Planifiée';
}

const formatter = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export const displayDate = (value: string) => formatter.format(new Date(value));
