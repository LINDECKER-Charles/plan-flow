import { duplicate, empty, moveDate, status } from './documents';

describe('Cycle de préparation', () => {
  it('isole le contenu du modèle et retire les preuves lors de la duplication', () => {
    const source = empty('template');
    source.icon = 'C:/a.png';
    source.steps[0]!.fields.push({
      id: 'i',
      label: 'Textures',
      kind: 'image',
      min: 2,
      max: null,
      values: ['C:/a.png'],
    });
    const draft = duplicate(source, 'publication');
    expect(draft.templateId).toBe(source.id);
    expect(draft.icon).toBeNull();
    draft.icon = 'C:/b.png';
    draft.tags = ['Hiver'];
    expect(source.icon).toBe('C:/a.png');
    expect(draft.id).not.toEqual(source.id);
    draft.steps[0]!.fields[0]!.values.push('C:/b.png');
    expect(source.steps[0]!.fields[0]!.values).toHaveLength(1);
    expect(status(draft)).toBe('Sans date');
    Object.assign(draft.steps[0]!, { done: true, proof: 'preuve', doneBy: 'Codex' });
    const copy = duplicate(draft, 'template');
    expect(copy.steps[0]).toMatchObject({ done: false, proof: '', doneBy: null });
    expect(copy.templateId).toBeNull();
    expect(copy.tags).toEqual([]);
    expect(copy.icon).toBeNull();
    expect(status(draft)).toBe('Terminée');
  });
  it('compte une étape passée sans lui attribuer de preuve et la réinitialise à la copie', () => {
    const draft = empty('publication');
    Object.assign(draft.steps[0]!, { optional: true, skipped: true, doneBy: 'Claude' });
    expect(status(draft)).toBe('Terminée');
    expect(duplicate(draft, 'publication').steps[0]).toMatchObject({
      skipped: false,
      optional: true,
      done: false,
      doneBy: null,
    });
  });
  it('conserve l’heure locale en déplaçant une publication', () => {
    const doc = empty('publication');
    doc.scheduledAt = '2026-03-26T23:15';
    expect(moveDate(doc, '2026-04-04').scheduledAt).toBe('2026-04-04T23:15');
    expect(doc.scheduledAt).toBe('2026-03-26T23:15');
  });
});
