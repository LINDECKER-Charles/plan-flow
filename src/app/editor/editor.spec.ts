import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { empty } from '../documents';
import type { Document } from '../model';
import { Editor } from './editor';

function mount(source: Document, initialStep: string | null = null) {
  const fixture = TestBed.createComponent(Editor);
  fixture.componentRef.setInput('document', source);
  fixture.componentRef.setInput('initialStep', initialStep);
  fixture.componentRef.setInput('tagOptions', ['Podcast', 'Vidéo']);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const entry = host.querySelector<HTMLInputElement>('#tag-entry')!;
  const type = (value: string) => {
    entry.focus();
    entry.value = value;
    entry.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const key = (key: string) => {
    entry.dispatchEvent(new KeyboardEvent('keydown', { key }));
    fixture.detectChanges();
  };
  const saved: Document[] = [];
  fixture.componentInstance.save.subscribe((doc) => saved.push(doc));
  return { fixture, host, entry, type, key, saved, editor: fixture.componentInstance };
}

describe('Interface de l’éditeur', () => {
  it('édite les tags sur une publication', () => {
    const source = empty('publication');
    source.title = 'Annonce';
    const { editor, entry, type, key, host, fixture, saved } = mount(source);
    type('  Test  ');
    key('Enter');
    type('Essai');
    key(',');
    type('test, Diffusion');
    type('pod');
    key('ArrowDown');
    key('Enter');
    type('Final');
    entry.blur();
    fixture.detectChanges();
    expect(editor.draft.tags).toEqual(['Test', 'Essai', 'Diffusion', 'Podcast', 'Final']);
    host.querySelector<HTMLButtonElement>('[aria-label="Retirer le tag Essai"]')!.click();
    editor.submit();
    expect(saved[0]?.tags).toEqual(['Test', 'Diffusion', 'Podcast', 'Final']);
    expect(source.tags).toEqual([]);
  });

  it('préserve un tag trop long et empêche son enregistrement', () => {
    const source = empty('publication');
    source.title = 'Annonce';
    const { editor, type, entry, saved } = mount(source);
    type('z'.repeat(49));
    entry.blur();
    editor.submit();
    expect(saved).toHaveLength(0);
    expect(entry.value).toHaveLength(49);
    type('Corrigé');
    editor.submit();
    expect(saved[0]?.tags).toEqual(['Corrigé']);
  });

  it('garde le choix d’icône actif sur une publication commencée et verrouille uniquement la structure traitée', () => {
    const source = empty('publication');
    const first = source.steps[0]!;
    first.done = true;
    first.proof = 'https://example.org/post';
    source.steps.push({ ...first, id: 'later', done: false, proof: '' });
    const { fixture, editor, host } = mount(source);
    expect(editor.active).toBe(1);
    host.querySelector<HTMLButtonElement>('.step')!.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.modes button:last-child')!.click();
    fixture.detectChanges();
    expect(host.querySelector('app-icon-picker button')?.matches(':disabled')).toBe(false);
    expect(host.querySelector('.configuration select')?.matches(':disabled')).toBe(true);
    expect(
      host.querySelector('[aria-label="Ajouter une étape de préparation"]')?.matches(':disabled'),
    ).toBe(false);
  });

  it('avance après la sauvegarde du saut et conserve le brouillon tant qu’elle reste en attente', () => {
    const source = empty('publication');
    source.title = 'Annonce';
    const first = source.steps[0]!;
    first.phase = 'preparation';
    first.optional = true;
    source.steps.push({ ...first, id: 'next', phase: 'publication' });
    const { editor, fixture, saved } = mount(source);
    editor.submit('skip');
    expect(editor.active).toBe(0);
    expect(editor.draft.steps[0]?.skipped).toBe(false);
    expect(saved[0]?.steps[0]?.skipped).toBe(true);
    fixture.componentRef.setInput('document', saved[0]);
    fixture.detectChanges();
    expect(editor.active).toBe(1);
    expect(editor.completed).toBe(1);
  });
  it('enregistre un modèle sans icône ni tags et permet de choisir plusieurs prérequis', () => {
    const source = empty('template');
    source.title = 'Modèle';
    const first = source.steps[0]!;
    source.steps.push(
      { ...first, id: 'a', title: 'Images' },
      { ...first, id: 'b', title: 'Vidéos' },
    );
    const { editor, host, fixture, saved } = mount(source);
    expect(host.querySelector('app-tags-editor,app-icon-picker')).toBeNull();
    const boxes = host.querySelectorAll<HTMLInputElement>('.dependency-picker input');
    expect(boxes).toHaveLength(2);
    boxes[0]!.click();
    boxes[1]!.click();
    fixture.detectChanges();
    editor.submit();
    expect(saved[0]?.steps[0]?.dependsOn).toEqual(['a', 'b']);
    boxes[0]!.click();
    fixture.detectChanges();
    expect(editor.draft.steps[0]?.dependsOn).toEqual(['b']);
    host.querySelectorAll<HTMLButtonElement>('.step')[2]!.click();
    fixture.detectChanges();
    expect(host.querySelector('.dependency-picker')?.textContent).not.toContain(first.title);
  });

  it('configure une preuve automatique puis supprime les références au retrait du prérequis', async () => {
    const source = empty('template');
    source.title = 'Modèle';
    const first = source.steps[0]!;
    first.phase = 'publication';
    first.proofKind = 'url';
    first.title = 'Nexus';
    source.steps.push({
      ...first,
      id: 'video',
      title: 'Vidéo',
      dependsOn: [first.id],
      fields: [
        {
          id: 'desc',
          kind: 'text',
          label: 'Description',
          min: 1,
          max: 1,
          values: ['Texte préparé'],
        },
      ],
    });
    const { editor, host, fixture, saved } = mount(source);
    host.querySelectorAll<HTMLButtonElement>('.step')[1]!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const select = host.querySelector<HTMLSelectElement>('.link-source select')!;
    expect(select.options[1]?.textContent).toContain('Nexus');
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    editor.submit();
    expect(saved[0]?.steps[1]?.fields[0]?.linkFrom).toBe(first.id);

    host.querySelector<HTMLButtonElement>('.step')!.click();
    fixture.detectChanges();
    const dialog = host.querySelector('dialog')!;
    dialog.showModal = () => {};
    editor.removeStep();
    expect(editor.confirmation?.detail).toContain('Vidéo');
    expect(editor.draft.steps).toHaveLength(2);
    editor.confirmation!.accept();
    editor.submit();
    expect(saved[1]?.steps).toHaveLength(1);
    expect(saved[1]?.steps[0]?.dependsOn).toEqual([]);
    expect(saved[1]?.steps[0]?.fields[0]?.linkFrom).toBeUndefined();
    expect(saved[1]?.steps[0]?.fields[0]?.values).toEqual(['Texte préparé']);
  });

  it('ouvre le premier prérequis disponible et propose la navigation depuis une étape bloquée', () => {
    const source = empty('publication');
    source.title = 'Test';
    const first = source.steps[0]!;
    first.dependsOn = ['ready'];
    first.optional = true;
    source.steps.push({ ...first, id: 'ready', title: 'Vidéo', dependsOn: [] });
    const { editor, host, fixture, saved } = mount(source);
    expect(editor.active).toBe(1);
    host.querySelector<HTMLButtonElement>('.step')!.click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.bottom button:disabled')).toHaveLength(2);
    host.querySelector<HTMLButtonElement>('.dependencies .pending')!.click();
    fixture.detectChanges();
    expect(editor.active).toBe(1);
    editor.submit('skip');
    fixture.componentRef.setInput('document', saved[0]);
    fixture.detectChanges();
    expect(editor.active).toBe(0);
    expect(host.querySelector('.dependencies .pending')).toBeNull();
    expect(host.querySelector('.bottom button:disabled')).toBeNull();
  });

  it('ouvre le détail explicitement demandé et conserve les preuves historiques de préparation', () => {
    const source = empty('publication');
    source.title = 'Test';
    const first = source.steps[0]!;
    first.phase = 'preparation';
    source.steps.push({ ...first, id: 'target', proof: 'Vérifié' });
    const { editor, host, saved } = mount(source, 'target');
    expect(editor.active).toBe(1);
    expect(host.querySelector('#proof')).toBeNull();
    expect(host.querySelector('.legacy')?.textContent).toContain('Vérifié');
    editor.submit('finish');
    expect(saved[0]?.steps[1]).toMatchObject({ proof: 'Vérifié', done: true });
  });

  it('réutilise les liens et médias préparés sans doublon ni remplacement', () => {
    const source = empty('publication');
    const first = source.steps[0]!;
    const file = {
      id: 'archive',
      kind: 'file' as const,
      label: 'Archive',
      min: 1,
      max: 1,
      values: ['F:/Mod.zip'],
    };
    const proof = 'https://example.org/mod';
    source.steps = [
      { ...first, id: 'prep', phase: 'preparation', done: true, fields: [file] },
      {
        ...first,
        fields: [
          { ...file, values: [] },
          { ...file, id: 'text', kind: 'text', label: 'Description', values: ['Test'] },
        ],
      },
      { ...first, id: 'mod', done: true, proof },
      { ...first, id: 'same', done: true, proof },
    ];
    const { host, fixture, editor } = mount(source);
    const reuse = host.querySelector<HTMLButtonElement>('.reuse button')!;
    reuse.click();
    fixture.detectChanges();
    expect(host.querySelector('.reuse')).toBeNull();
    const links = host.querySelectorAll<HTMLButtonElement>('.suggestions button');
    expect(links).toHaveLength(1);
    links[0]!.click();
    links[0]!.click();
    fixture.detectChanges();
    expect(links[0]?.disabled).toBe(true);
    expect(editor.draft.steps[1]?.fields.map((f) => f.values)).toEqual([
      ['F:/Mod.zip'],
      ['Test\n' + proof],
    ]);
  });
});
