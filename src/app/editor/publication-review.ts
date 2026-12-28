import {
  AfterViewInit,
  Component,
  ElementRef,
  computed,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { mdiArrowLeft, mdiArrowRight, mdiBookOpenPageVariantOutline, mdiClose } from '@mdi/js';
import { Icon } from '../icon';
import { MediaPreview } from '../media-preview';
import type { Document } from '../model';
import { channels, phases, requirement, StepGraph } from './editor-state';

@Component({
  selector: 'app-publication-review',
  imports: [Icon, MediaPreview],
  templateUrl: './publication-review.html',
  styleUrl: './publication-review.scss',
})
export class PublicationReview implements AfterViewInit {
  readonly publication = input.required<Document>();
  readonly start = input.required<number>();
  readonly exitReview = output<number>();
  readonly index = linkedSignal(() => this.start());
  readonly graph = computed(() => new StepGraph(this.publication().steps));
  readonly channels = channels;
  readonly phases = phases;
  readonly requirement = requirement;
  readonly icons = {
    book: mdiBookOpenPageVariantOutline,
    close: mdiClose,
    previous: mdiArrowLeft,
    next: mdiArrowRight,
  };
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('review');
  readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  ngAfterViewInit() {
    this.dialog().nativeElement.showModal();
  }

  go(index: number) {
    if (index === this.index() || !this.publication().steps[index]) return;
    this.index.set(index);
    const content = this.content().nativeElement;
    content.scrollTop = 0;
    content.focus({ preventScroll: true });
  }

  navigate(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented)
      return;
    const target = event.target;
    if (
      !(target instanceof Element) ||
      target.closest('dialog') !== this.dialog().nativeElement ||
      target.closest('video')
    )
      return;
    switch (event.key) {
      case 'ArrowLeft':
        this.go(this.index() - 1);
        break;
      case 'ArrowRight':
        this.go(this.index() + 1);
        break;
      case 'Home':
        this.go(0);
        break;
      case 'End':
        this.go(this.publication().steps.length - 1);
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
