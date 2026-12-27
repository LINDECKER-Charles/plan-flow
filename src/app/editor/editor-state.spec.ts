import { describe, expect, it } from 'vitest';
import { empty } from '../documents';
import type { Document, Step } from '../model';
import {
  prepare,
  progress,
  canMove,
  placeInPhase,
  StepGraph,
  containsLink,
  addTags,
  tagSuggestions,
} from './editor-state';

function scenario(): Document {
  const step: Step = {
    id: 'step1',
    dependsOn: [],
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
        dependsOn: ['step1'],
        title: 'Publier',
        phase: 'publication',
        proofKind: 'url',
        fields: [],
      },
    ],
  };
}

describe('Éditeur de publication', () => {
  it('reconnaît le lien exact au milieu du texte, sans confondre deux numéros de mod', () => {
    const url = 'https://example.org/mods/10';
    expect(containsLink('Voir (' + url + '/).', url)).toBe(true);
    expect(containsLink(url + '0', url)).toBe(false);
    expect(containsLink('https://example.org/?url=' + url, url)).toBe(false);
    expect(containsLink(url + '0 puis ' + url, url + '/')).toBe(true);
  });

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
    expect(prepare(draft, 'finish', 0)).toHaveProperty('steps.0.done', true);
    step.proof = 'Ancienne preuve';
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
    draft.steps[0]!.dependsOn = [];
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
    draft.tags = ['Ancien'];
    expect(prepare(draft, 'save', 0)).toEqual({ ...draft, tags: [], icon: null });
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

  it('insère une préparation indépendante après une publication traitée sans déplacer cette publication manuellement', () => {
    const { steps } = scenario();
    steps[0]!.done = true;
    Object.assign(steps[1]!, { optional: true, skipped: true });
    const extra = { ...steps[1]!, id: 'new', skipped: false };
    expect(placeInPhase(steps, extra, 'preparation')).toBe(1);
    expect(steps).toHaveLength(3);
    expect(placeInPhase(steps, extra, 'publication')).toBe(2);
    expect(canMove(steps, 2, -1)).toBe(false);
  });

  it('valide une branche indépendante avec preuve et accepte un prérequis placé plus bas', () => {
    const draft = scenario();
    const second = draft.steps[1]!;
    second.dependsOn = ['third'];
    draft.steps.push({ ...second, id: 'third', dependsOn: [], optional: true });
    expect(prepare(draft, 'finish', 2)).toHaveProperty(
      'message',
      expect.stringContaining('preuve'),
    );
    expect(prepare(draft, 'finish', 1)).toHaveProperty(
      'message',
      expect.stringContaining('prérequis'),
    );
    const skipped = prepare(draft, 'skip', 2);
    if ('message' in skipped) throw new Error(skipped.message);
    skipped.steps[1]!.proof = 'https://example.org/article';
    expect(prepare(skipped, 'finish', 1)).toHaveProperty('steps.1.done', true);
    expect(prepare(skipped, 'finish', 2)).toHaveProperty('message');
  });

  it('rouvre les descendants directs et indirects de toute position et préserve les autres branches', () => {
    const draft = scenario();
    const root = draft.steps[1]!;
    Object.assign(root, { dependsOn: [], proof: 'https://example.org/mod', done: true });
    draft.steps = [
      { ...root, id: 'grandchild', dependsOn: ['child'] },
      { ...root, id: 'child', dependsOn: [root.id], optional: true, skipped: true, done: false },
      root,
      { ...root, id: 'other', doneBy: 'Bob' },
    ];
    const result = prepare(draft, 'reopen', 2);
    if ('message' in result) throw new Error(result.message);
    expect(result.steps.map((s) => s.done || s.skipped)).toEqual([false, false, false, true]);
    expect(result.steps[3]).toEqual(draft.steps[3]);
    expect(result.steps[0]?.proof).toBe(root.proof);
  });

  it.each([
    ['doublon', ['step1', 'step1']],
    ['inconnue', ['absent']],
    ['auto-référence', ['step2']],
  ] as const)('refuse une dépendance invalide (%s)', (_, ids) => {
    const draft = scenario();
    draft.steps[1]!.dependsOn = [...ids];
    expect(prepare(draft, 'save', 1)).toMatchObject({ step: 1, setup: true });
  });

  it('exclut les cycles transitifs et les dépendances de préparation vers une publication', () => {
    const draft = scenario();
    const [first, second] = draft.steps as [Step, Step];
    first.dependsOn = [second.id];
    expect(prepare(draft, 'save', 0)).toHaveProperty(
      'message',
      expect.stringContaining('préparation'),
    );
    first.phase = 'publication';
    draft.steps.push({ ...second, id: 'third', dependsOn: [second.id] });
    first.dependsOn = ['third'];
    expect(prepare(draft, 'save', 0)).toHaveProperty(
      'message',
      expect.stringContaining('circulaire'),
    );
    first.dependsOn = [];
    expect(new StepGraph(draft.steps).choices(first)).toEqual([]);
    expect(placeInPhase(draft.steps, second, 'preparation')).toBe(1);
    expect(second.phase).toBe('publication');
  });

  it('propose les preuves des ancêtres et retire uniquement le réglage invalidé', () => {
    const draft = scenario();
    const [first, second] = draft.steps as [Step, Step];
    Object.assign(first, { phase: 'publication', proofKind: 'url' });
    const field = {
      ...first.fields[0]!,
      kind: 'text' as const,
      values: ['Légende'],
      linkFrom: first.id,
    };
    const third = { ...second, id: 'final', dependsOn: [second.id], fields: [field] };
    draft.steps.push(third);
    expect(new StepGraph(draft.steps).linkSources(third)).toEqual([first, second]);
    second.dependsOn = [];
    new StepGraph(draft.steps).clearInvalidSources();
    expect(field.linkFrom).toBeUndefined();
    expect(field.values).toEqual(['Légende']);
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
