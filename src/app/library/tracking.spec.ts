import { describe, expect, it } from 'vitest';
import { empty } from '../documents';
import { buildMatrix, nexusIncomplete } from './tracking';

describe('Suivi des publications', () => {
  it('aligne les titres par phase et conserve les doublons malgré les identifiants distincts', () => {
    const first = empty('publication');
    const second = empty('publication');
    const step = first.steps[0]!;
    first.steps.push({ ...step, id: 'again' }, { ...step, id: 'prep', phase: 'preparation' });
    second.steps[0]!.done = true;
    const result = buildMatrix([first, second]);
    expect(result.phases.map((p) => p.columns.length)).toEqual([1, 2]);
    expect(result.rows[1]!.cells.map((c) => c.state)).toEqual(['Absente', 'Validée', 'Absente']);
    expect(result.rows[1]!.remaining).toBe(0);
    expect(buildMatrix([first, second], 'publication').rows[0]!.cells).toHaveLength(2);
    expect(buildMatrix([first, second], 'preparation').rows[1]!.cells[0]!.state).toBe('Absente');
  });

  it('exige une publication Nexus validée et accepte un prérequis passé', () => {
    const doc = empty('publication');
    const step = doc.steps[0]!;
    step.channel = 'nexus';
    doc.steps.push({ ...step, id: 'suite', dependsOn: [step.id], channel: 'youtube' });
    const state = () => buildMatrix([doc]).rows[0]!.cells[1]!.state;
    expect(state()).toBe('Bloquée');
    step.skipped = true;
    expect(state()).toBe('À faire');
    expect(nexusIncomplete(doc)).toBe(false);
    step.skipped = false;
    step.done = true;
    step.phase = 'preparation';
    expect(nexusIncomplete(doc)).toBe(false);
    step.phase = 'publication';
    expect(nexusIncomplete(doc)).toBe(true);
    doc.steps[1]!.done = true;
    expect(nexusIncomplete(doc)).toBe(false);
  });
});
