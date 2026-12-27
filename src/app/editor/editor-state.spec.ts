import { describe, expect, it } from 'vitest';
import { empty } from '../documents';
import type { Document, Step } from '../model';
import {
  prepare,
  progress,
  canMove,
  placeInPhase,
  preparationLocked,
  addTags,
  tagSuggestions,
} from './editor-state';

function scenario(): Document {
  const step: Step = {
    id: 'step1',
    title: 'Préparer',
    phase: 'preparation',
    optional: false,
    skipped: false,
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
    steps: [
      step,
      {
        ...step,
        id: 'step2',
        title: 'Publier',
        phase: 'publication',
        proofKind: 'url',
        fields: [],
      },
    ],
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

  it('enregistre les modèles réutilisables sans exiger les valeurs finales', () => {
    const draft = scenario();
    draft.kind = 'template';
    draft.icon = 'F:/Photos/thumbnail.png';
    expect(prepare(draft, 'save', 0)).toEqual(draft);
    draft.steps[0]!.optional = true;
    expect(prepare(draft, 'skip', 0)).toHaveProperty('message');
    expect(prepare(draft, 'finish', 0)).toHaveProperty('message');
  });

  it('permet de passer uniquement la prochaine étape facultative', () => {
    const draft = scenario();
    draft.steps[1]!.optional = true;
    expect(prepare(draft, 'skip', 0)).toHaveProperty('message');
    expect(prepare(draft, 'skip', 1)).toHaveProperty('message');
    draft.steps[0]!.optional = true;
    expect(prepare(draft, 'finish', 0)).toHaveProperty('message');
    const skipped = prepare(draft, 'skip', 0);
    if ('message' in skipped) throw new Error(skipped.message);
    expect(skipped.steps[0]).toMatchObject({ done: false, skipped: true, proof: '' });
    expect(draft.steps[0]!.skipped).toBe(false);
    skipped.steps[1]!.proof = 'https://example.org/post';
    const finished = prepare(skipped, 'finish', 1);
    expect(finished).toHaveProperty('steps.1.done', true);
    expect(finished).toHaveProperty('steps.1.skipped', false);
  });

  it('rouvre une étape passée et les validations suivantes sans perte de contenu', () => {
    const draft = scenario();
    Object.assign(draft.steps[0]!, {
      optional: true,
      skipped: true,
      proof: 'Brouillon',
      doneBy: 'Alice',
    });
    Object.assign(draft.steps[1]!, { done: true, proof: 'https://example.org/', doneBy: 'Bob' });
    const result = prepare(draft, 'reopen', 0);
    expect(result).toHaveProperty('steps.0.skipped', false);
    expect(result).toHaveProperty('steps.0.proof', 'Brouillon');
    expect(result).toHaveProperty('steps.0.doneBy', null);
    expect(result).toHaveProperty('steps.1.done', false);
    expect(result).toHaveProperty('steps.1.proof', 'https://example.org/');
  });

  it('insère et reclasse les étapes à la fin de leur phase', () => {
    const { steps } = scenario();
    const extra = { ...steps[0]!, id: 'new' };
    expect(placeInPhase(steps, extra, 'preparation')).toBe(1);
    expect(steps.map((s) => s.id)).toEqual(['step1', 'new', 'step2']);
    expect(canMove(steps, 1, -1)).toBe(true);
    expect(canMove(steps, 1, 1)).toBe(false);
    expect(placeInPhase(steps, extra, 'publication')).toBe(2);
    expect(steps.map((s) => s.id)).toEqual(['step1', 'step2', 'new']);
    expect(extra.phase).toBe('publication');
  });

  it('protège les étapes déjà traitées contre un déplacement ou une insertion en amont', () => {
    const { steps } = scenario();
    steps[0]!.done = true;
    Object.assign(steps[1]!, { optional: true, skipped: true });
    const extra = { ...steps[1]!, id: 'new', skipped: false };
    expect(preparationLocked(steps)).toBe(true);
    expect(placeInPhase(steps, extra, 'preparation')).toBe(-1);
    expect(steps).toHaveLength(2);
    expect(placeInPhase(steps, extra, 'publication')).toBe(2);
    expect(canMove(steps, 2, -1)).toBe(false);
    expect(placeInPhase(steps, extra, 'preparation')).toBe(2);
    expect(extra.phase).toBe('publication');
  });

  it('refuse une publication avant une préparation et un saut hors ordre', () => {
    const draft = scenario();
    draft.steps.reverse();
    expect(prepare(draft, 'save', 0)).toHaveProperty('message');
    draft.steps.reverse();
    Object.assign(draft.steps[1]!, { skipped: true, optional: true });
    expect(prepare(draft, 'save', 0)).toHaveProperty('message');
  });
});

describe('Tags', () => {
  it('nettoie les espaces, préserve la casse initiale et déduplique les accents', () => {
    expect(addTags(['RPG'], 'rpg,  Édition, , ÉDITION,   VF   ')).toEqual(['RPG', 'Édition', 'VF']);
    expect(
      tagSuggestions([' Images ', 'images', 'Montage', 'MONTAGE', 'Divers'], ['IMAGES'], 'AgE'),
    ).toEqual(['Montage']);
  });
  it('compte les caractères et refuse un ajout en bloc sans toucher aux tags existants', () => {
    const tags = Array.from({ length: 31 }, (_, i) => 'tag' + i);
    expect(addTags(tags, 'a, b')).toEqual(expect.stringContaining('32'));
    expect(tags).toHaveLength(31);
    expect(addTags(tags, '🎬'.repeat(48))).toHaveLength(32);
    expect(addTags([], 'x'.repeat(49))).toEqual(expect.stringContaining('48'));
  });
});
