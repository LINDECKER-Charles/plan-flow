import { Component, computed, input, output } from '@angular/core';
import {
  mdiCheckCircle,
  mdiCircleOutline,
  mdiLockOutline,
  mdiSkipNextCircleOutline,
} from '@mdi/js';
import { Icon } from '../icon';
import { handled } from '../documents';
import type { Document } from '../model';

export function nexusIncomplete(doc: Document) {
  return (
    doc.steps.some((s) => s.channel === 'nexus' && s.phase === 'publication' && s.done) &&
    doc.steps.some((s) => !handled(s))
  );
}

function indexSteps(doc: Document) {
  const resolved = new Set(doc.steps.filter(handled).map((s) => s.id));
  const names = new Map(doc.steps.map((s) => [s.id, s.title]));
  const occurrences = new Map<string, number>();
  return doc.steps.map((step) => {
    const title = step.title.trim().replace(/\s+/g, ' ');
    const base = step.phase + ':' + title.toLowerCase();
    const occurrence = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, occurrence);
    const missing = step.dependsOn.filter((id) => !resolved.has(id));
    const state = step.done
      ? 'Validée'
      : step.skipped
        ? 'Passée'
        : missing.length
          ? 'Bloquée'
          : 'À faire';
    const reason =
      state === 'Bloquée'
        ? ' · En attente de ' + missing.map((id) => names.get(id) ?? 'étape absente').join(', ')
        : '';
    return {
      id: step.id,
      key: base + ':' + occurrence,
      title: occurrence > 1 ? title + ' (' + occurrence + ')' : title,
      phase: step.phase,
      state,
      hint: doc.title + ' · ' + title + ' · ' + state + reason,
    };
  });
}

export function buildMatrix(documents: readonly Document[], phaseFilter = '') {
  const indexed = documents.map((doc) => {
    const steps = indexSteps(doc);
    return {
      doc,
      steps: new Map(steps.map((step) => [step.key, step])),
      remaining: doc.steps.filter((s) => !handled(s)).length,
    };
  });
  const columns = new Map(indexed.flatMap((row) => [...row.steps]));
  const phases = (['preparation', 'publication'] as const)
    .filter((phase) => !phaseFilter || phaseFilter === phase)
    .map((phase) => ({
      label: phase === 'preparation' ? 'Préparation' : 'Publication',
      columns: [...columns.values()].filter((column) => column.phase === phase),
    }))
    .filter((group) => group.columns.length);
  const ordered = phases.flatMap((group) => group.columns);
  const rows = indexed.map(({ doc, steps, remaining }) => ({
    doc,
    remaining,
    cells: ordered.map(
      (column) =>
        steps.get(column.key) ?? {
          id: '',
          key: column.key,
          state: 'Absente',
          hint: doc.title + ' · ' + column.title + ' · Étape absente de cette fiche',
        },
    ),
  }));
  return { phases, rows };
}

@Component({
  selector: 'app-tracking',
  imports: [Icon],
  templateUrl: './tracking.html',
  styleUrl: './tracking.scss',
})
export class Tracking {
  readonly documents = input.required<readonly Document[]>();
  readonly open = output<Document>();
  readonly phase = input('');
  readonly openStep = output<{ doc: Document; id: string }>();
  protected readonly icons: Record<string, string> = {
    Validée: mdiCheckCircle,
    'À faire': mdiCircleOutline,
    Bloquée: mdiLockOutline,
    Passée: mdiSkipNextCircleOutline,
  };
  protected readonly states = Object.keys(this.icons);
  protected readonly matrix = computed(() => buildMatrix(this.documents(), this.phase()));
}
