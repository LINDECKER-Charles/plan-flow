import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, inject, OnDestroy } from '@angular/core';

const hints = new Map([
  ['Planifier', 'Préparer une publication pour le jour sélectionné'],
  ['Actualiser', 'Recharger les dernières modifications de la base'],
  ['Calendrier', 'Afficher le calendrier des publications'],
  ['Modèles', 'Créer et modifier les modèles'],
  ['Publications', 'Rechercher et regrouper les publications'],
  ['Agents', 'Accéder aux commandes pour les agents'],
  ['Aujourd’hui', 'Revenir à la date du jour'],
  ['Enregistrer', 'Enregistrer les modifications de cette fiche'],
  ['Réglages', 'Modifier la phase, les champs et la preuve demandée'],
  ['Préparer un brouillon', 'Créer une publication sans date'],
  ['Retour', 'Revenir à la vue précédente'],
  ['Dupliquer', 'Créer une copie'],
  ['Historique', 'Afficher les versions précédentes'],
  ['Utiliser', 'Créer une publication à partir de ce modèle'],
  ['Nouvelle publication', 'Préparer une nouvelle publication'],
  ['Repasser en brouillon', 'Retirer la publication du calendrier'],
]);

function label(button: HTMLElement, title: string | null): string {
  const explicit = button.dataset['tooltip']?.trim();
  if (explicit) return explicit;
  const heading = button.querySelector('strong');
  if (button.matches('.main') && heading) return 'Ouvrir ' + heading.textContent.trim();
  const copy = button.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll('app-icon, svg, small, [aria-hidden="true"], .meta, .channels')
    .forEach((node) => node.remove());
  const name =
    title?.trim() ||
    button.getAttribute('aria-label')?.trim() ||
    copy.textContent.trim().replace(/\s+/g, ' ');
  if (button.closest('[draggable="true"]') && !title && !button.hasAttribute('aria-label')) {
    return 'Ouvrir ou faire glisser pour planifier · ' + name;
  }
  return hints.get(name) ?? name;
}

@Directive({ selector: '[appButtonTooltips]' })
export class ButtonTooltips implements OnDestroy {
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly doc = inject(DOCUMENT);
  private readonly events = new AbortController();
  private readonly tip = this.doc.createElement('div');
  private active?: HTMLElement;
  private title: string | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private dragging = false;

  constructor() {
    this.tip.className = 'nsd-tooltip';
    this.tip.setAttribute('role', 'tooltip');
    this.tip.style.overflowWrap = 'anywhere';
    this.tip.style.zIndex = '2147483647';
    const options = { signal: this.events.signal, capture: true };
    this.root.addEventListener(
      'pointerover',
      (event) => {
        if (event.pointerType !== 'touch' && !event.buttons) this.schedule(event.target);
      },
      options,
    );
    this.root.addEventListener(
      'focusin',
      (event) => {
        if (event.target instanceof Element && event.target.matches(':focus-visible'))
          this.schedule(event.target);
      },
      options,
    );
    this.root.addEventListener(
      'pointerout',
      (event) => {
        if (!(event.relatedTarget instanceof Node && this.active?.contains(event.relatedTarget)))
          this.hide();
      },
      options,
    );
    this.doc.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') this.hide();
      },
      options,
    );
    this.doc.addEventListener(
      'dragstart',
      () => {
        this.dragging = true;
        this.hide();
      },
      options,
    );
    this.doc.addEventListener('dragend', () => (this.dragging = false), options);
    for (const type of ['scroll', 'focusout', 'pointerdown', 'click', 'close', 'pointercancel']) {
      this.doc.addEventListener(type, this.hide, options);
    }
    this.doc.defaultView?.addEventListener('blur', this.hide, { signal: this.events.signal });
    this.doc.defaultView?.addEventListener('resize', this.hide, options);
  }

  private schedule(target: EventTarget | null) {
    const button =
      target instanceof Element
        ? target.closest<HTMLElement>('button, ion-button, [role="button"]')
        : null;
    if (this.dragging || !button || button === this.active) return;
    this.hide();
    this.active = button;
    this.title = button.getAttribute('title');
    if (this.title !== null) button.removeAttribute('title');
    this.timer = setTimeout(() => {
      if (!button.isConnected) return this.hide();
      this.tip.textContent = label(button, this.title);
      if (!this.tip.textContent) return this.hide();
      const container = button.closest('dialog') ?? this.root;
      container.append(this.tip);
      if (this.tip.showPopover) {
        this.tip.popover = 'manual';
        this.tip.showPopover();
      }
      const rect = button.getBoundingClientRect();
      const { width, height } = this.tip.getBoundingClientRect();
      const left = rect.left + (rect.width - width) / 2;
      const top = rect.top >= height + 16 ? rect.top - height - 8 : rect.bottom + 8;
      this.tip.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px';
      this.tip.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px';
    }, 350);
  }

  private readonly hide = () => {
    clearTimeout(this.timer);
    this.tip.remove();
    if (this.active && this.title !== null && !this.active.hasAttribute('title'))
      this.active.title = this.title;
    this.active = undefined;
  };

  ngOnDestroy() {
    this.events.abort();
    this.hide();
  }
}
