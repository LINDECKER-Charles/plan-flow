import { describe, expect, it } from 'vitest';
import { empty } from '../documents';
import type { Document, Step } from '../model';
import { prepare, progress } from './editor-state';

function scenario(): Document {
  const step: Step = {
    id: 'step1',
    title: 'Préparer',
    channel: 'other',
    proofKind: 'text',
    fields: [{ id: 'cover', label: 'Couverture', kind: 'image', min: 1, max: 1, values: [] }],
    proof: '',
    done: false,
    doneBy: null,
    doneAt: null,
  };
  return {
    ...empty('publication'),
    title: 'Test',
    steps: [step, { ...step, id: 'step2', title: 'Publier', proofKind: 'url', fields: [] }],
  };
}

describe('Éditeur de publication', () => {
  it('distingue la préparation du contenu de la validation', () => {
    const step = scenario().steps[0]!;
    expect(progress(step)).toBe('0/1 champ prêt');
    step.fields[0]!.values = ['C:/Mod/capture.jpg'];
    expect(progress(step)).toBe('Contenu prêt');
    expect(step.done).toBe(false);
  });

  it('conserve un brouillon incomplet et les étapes préparées hors ordre', () => {
    const draft = scenario();
    draft.steps[1]!.proof = 'https://example.org/post';
    expect(prepare(draft, 'save', 1)).toEqual(draft);
    expect(prepare(draft, 'finish', 1)).toHaveProperty('message');
  });

  it('vérifie les champs et la preuve sans muter le document', () => {
    const draft = scenario();
    const step = draft.steps[0]!;
    expect(prepare(draft, 'finish', 0)).toHaveProperty(
      'message',
      expect.stringContaining('Couverture'),
    );
    step.fields[0]!.values = ['capture.png'];
    expect(prepare(draft, 'finish', 0)).toHaveProperty(
      'message',
      expect.stringContaining('chemin'),
    );
    step.fields[0]!.values = ['F:\\Photos\\Mon visuel.JPG'];
    expect(prepare(draft, 'finish', 0)).toHaveProperty(
      'message',
      expect.stringContaining('preuve'),
    );
    step.proof = 'Contrôlé';
    expect(prepare(draft, 'finish', 0)).toHaveProperty('steps.0.done', true);
    expect(step.done).toBe(false);
  });

  it('refuse une limite incohérente sans tronquer les valeurs', () => {
    const draft = scenario();
    const field = draft.steps[0]!.fields[0]!;
    field.values = ['a', 'b', ''];
    expect(prepare(draft, 'save', 0)).toHaveProperty('message');
    expect(field.values).toHaveLength(3);
    field.max = null;
    expect(prepare(draft, 'save', 0)).toHaveProperty('steps.0.fields.0.values', ['a', 'b']);
    field.min = field.max = 0;
    expect(prepare(draft, 'save', 0)).toHaveProperty('setup', true);
  });

  it.each([
    'file:///secret',
    'https://localhost/test',
    'https://[::ffff:127.0.0.1]/',
    'http://192.168.10.1',
    'https://user@example.com/test',
  ])('refuse une preuve non publique (%s)', (proof) => {
    const draft = scenario();
    draft.steps.shift();
    draft.steps[0]!.proof = proof;
    expect(prepare(draft, 'finish', 0)).toHaveProperty('message');
  });

  it('rouvre la suite en conservant les preuves et sans conserver les validations', () => {
    const draft = scenario();
    for (const step of draft.steps) {
      step.done = true;
      step.proof = 'https://example.org/' + step.id;
      step.doneBy = 'Auteur';
    }
    const result = prepare(draft, 'reopen', 0);
    expect(result).toHaveProperty('steps.0.done', false);
    expect(result).toHaveProperty('steps.1.done', false);
    expect(result).toHaveProperty('steps.1.proof', 'https://example.org/step2');
    expect(result).toHaveProperty('steps.1.doneBy', null);
    expect(draft.steps[1]!.done).toBe(true);
  });

  it('permet de figer un modèle avant de renseigner les champs requis', () => {
    const draft = scenario();
    draft.kind = 'template';
    expect(prepare(draft, 'freeze', 0)).toHaveProperty('frozen', true);
    expect(draft.frozen).toBe(false);
    draft.steps = [];
    expect(prepare(draft, 'freeze', 0)).toHaveProperty('message');
  });
});
