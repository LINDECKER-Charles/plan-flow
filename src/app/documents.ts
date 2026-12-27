import type { Document, Step } from './model';

export function empty(kind: Document['kind']): Document {
  const step: Step = {
    id: crypto.randomUUID(),
    title: kind === 'template' ? 'Première étape' : 'Publier',
    channel: 'other',
    phase: kind === 'template' ? 'preparation' : 'publication',
    dependsOn: [],
    optional: false,
    skipped: false,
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
    icon: null,
    tags: [],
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
  if (kind === 'template' || source.kind === 'template') {
    copy.tags = [];
    copy.icon = null;
  }
  copy.scheduledAt = null;
  copy.templateId = kind === 'publication' && source.kind === 'template' ? source.id : null;
  copy.title = kind === source.kind ? source.title + ' (copie)' : '';
  for (const step of copy.steps) {
    step.done = step.skipped = false;
    step.doneBy = step.doneAt = null;
    step.proof = '';
  }
  return copy;
}

export function moveDate(source: Document, day: string): Document {
  return { ...source, scheduledAt: day + 'T' + (source.scheduledAt?.slice(11, 16) ?? '18:00') };
}

export const handled = (step: Step) => step.done || step.skipped;

export function phaseCounts(doc: Document) {
  const count = (phase: Step['phase']) => {
    const steps = doc.steps.filter((s) => s.phase === phase);
    return { total: steps.length, handled: steps.filter(handled).length };
  };
  return { preparation: count('preparation'), publication: count('publication') };
}

export function status(doc: Document) {
  if (doc.kind === 'template') return 'Modèle';
  if (doc.steps.length > 0 && doc.steps.every(handled)) return 'Terminée';
  if (!doc.scheduledAt) return 'Sans date';
  return doc.steps.some(handled) ? 'En cours' : 'Planifiée';
}

const formatter = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export const displayDate = (value: string) => formatter.format(new Date(value));
