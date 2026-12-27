import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { empty } from '../documents';
import type { Document } from '../model';
import { Editor } from './editor';

function mount(source: Document) {
  const fixture = TestBed.createComponent(Editor);
  fixture.componentRef.setInput('document', source);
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
  it.each(['template', 'publication'] as const)('édite les tags sur un document %s', (kind) => {
    const source = empty(kind);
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
    ).toBe(true);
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
});
