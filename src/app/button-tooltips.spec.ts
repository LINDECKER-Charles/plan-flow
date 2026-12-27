import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ButtonTooltips } from './button-tooltips';

@Component({ imports: [ButtonTooltips], template: '<div appButtonTooltips></div>' })
class Host {}

describe('ButtonTooltips', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement.querySelector('div');
    const button = document.createElement('button');
    root.append(button);
    const hover = () => button.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    const tip = () => root.querySelector('.nsd-tooltip');
    return { button, hover, tip };
  }

  it('affiche le titre en texte brut et rétablit le titre après Échap', () => {
    const { button, hover, tip } = setup();
    button.title = '<b>Action</b>';
    hover();
    expect(button.title).toBe('');
    expect(tip()).toBeNull();
    vi.advanceTimersByTime(400);
    expect(tip()?.textContent).toBe('<b>Action</b>');
    expect(tip()?.childElementCount).toBe(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(tip()).toBeNull();
    expect(button.title).toBe('<b>Action</b>');
  });

  it('annule une apparition pendant le glisser-déposer', () => {
    const { button, hover, tip } = setup();
    button.textContent = 'Déplacer';
    hover();
    button.dispatchEvent(new Event('dragstart', { bubbles: true }));
    hover();
    vi.advanceTimersByTime(400);
    expect(tip()).toBeNull();
  });

  it('affiche le nom accessible au clavier puis masque au défilement', () => {
    const { button, tip } = setup();
    button.setAttribute('aria-label', 'Fermer');
    button.focus();
    vi.advanceTimersByTime(400);
    expect(tip()?.textContent).toBe('Fermer');
    document.dispatchEvent(new Event('scroll'));
    expect(tip()).toBeNull();
  });
});
