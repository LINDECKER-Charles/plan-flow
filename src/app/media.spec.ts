import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FieldValues } from './editor/field-values';
import { mediaUrl } from './media';
import { MediaPreview } from './media-preview';

describe('Adresses de médias', () => {
  it('conserve les paramètres des liens directs y compris sans extension', async () => {
    await expect(mediaUrl(' https://example.invalid/été?i=23&v=1 ', 'image')).resolves.toBe(
      'https://example.invalid/%C3%A9t%C3%A9?i=23&v=1',
    );
    await expect(mediaUrl('http://example.invalid/a.mp4', 'video')).resolves.toBe(
      'http://example.invalid/a.mp4',
    );
  });

  it('refuse les autres protocoles, les identifiants et les partages réseau', async () => {
    for (const value of [
      'file:///C:/test.mp4',
      'data:image/png;base64,abc',
      'javascript:alert(1)',
      'https://user@example.invalid/x',
      '\\\\server\\share\\image.jpg',
      '../test.jpg',
    ]) {
      await expect(mediaUrl(value, 'image')).rejects.toThrow();
    }
  });

  it('garde le chemin local privé dans l’aperçu web', async () => {
    await expect(mediaUrl('F:\\Sorties\\Été 2026.jpg', 'image')).rejects.toThrow(/Windows/);
  });
});

describe('Aperçu de média', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('garde le champ éditable et permet d’agrandir la miniature après chargement', async () => {
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
    const fixture = TestBed.createComponent(FieldValues);
    fixture.componentRef.setInput('field', {
      id: 'ill',
      label: 'Couverture',
      kind: 'image',
      min: 0,
      max: 1,
      values: ['https://example.invalid/Mon%20%C3%A9t%C3%A9.png'],
    });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('input')?.readOnly).toBe(false);
    expect(host.querySelector('img')).toBeNull();
    const [block] = await fixture.getDeferBlocks();
    await block!.render(DeferBlockState.Complete);
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    const thumbnail = host.querySelector<HTMLButtonElement>('.thumbnail')!;
    expect(thumbnail.textContent).toContain('Mon été.png');
    expect(thumbnail.disabled).toBe(true);
    thumbnail.querySelector('img')!.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(thumbnail.disabled).toBe(false);
    const dialog = host.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    thumbnail.click();
    fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialog.querySelector('img')?.src).toBe(thumbnail.querySelector('img')?.src);
  });

  it('attend la fin de la saisie et écarte le précédent aperçu', async () => {
    const fixture = TestBed.createComponent(MediaPreview);
    fixture.componentRef.setInput('label', 'Illustration');
    fixture.componentRef.setInput('kind', 'image');
    fixture.componentRef.setInput('value', 'https://example.invalid/a');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(200);
    fixture.componentRef.setInput('value', 'https://example.invalid/b.png');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(100);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('img')).toBeNull();
    await vi.advanceTimersByTimeAsync(150);
    fixture.detectChanges();
    expect(host.querySelector('img')?.src).toBe('https://example.invalid/b.png');
    expect(host.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');
    fixture.componentRef.setInput('value', 'C:\\Images\\Été.png');
    fixture.detectChanges();
    expect(host.querySelector('img')).toBeNull();
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    expect(host.textContent).toContain('Windows');
  });

  it('présente les commandes sans lecture automatique et explique les liens indirects', async () => {
    const fixture = TestBed.createComponent(MediaPreview);
    fixture.componentRef.setInput('label', 'Bande-annonce');
    fixture.componentRef.setInput('kind', 'video');
    fixture.componentRef.setInput('value', 'https://example.invalid/watch');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const player = host.querySelector('video')!;
    expect(player.controls).toBe(true);
    expect(player.autoplay).toBe(false);
    expect(player.preload).toBe('metadata');
    player.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(host.querySelector('video')).toBeNull();
    expect(host.textContent).toContain('directement à un fichier');
  });
});
