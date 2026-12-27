import { Component, effect, input, output, signal } from '@angular/core';
import { mdiImageBrokenVariant } from '@mdi/js';
import { Icon } from './icon';
import { mediaUrl } from './media';

@Component({
  selector: 'app-thumbnail',
  imports: [Icon],
  host: { '[style.width.px]': 'size()', '[style.height.px]': 'size()', 'aria-hidden': 'true' },
  template: `
    @if (url(); as resolved) {
      <img
        [src]="resolved"
        alt=""
        draggable="false"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        (load)="loaded.emit(source())"
        (error)="fail()"
      />
    } @else if (broken()) {
      <app-icon [path]="missing" />
    }
  `,
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      vertical-align: middle;
      overflow: hidden;
      border-radius: 4px;
      pointer-events: none;
      background: var(--nsd-stroke-weak);
      color: var(--nsd-text-subdued);
    }
    img {
      width: 100%;
      height: 100%;
      min-height: 0;
      min-width: 0;
      object-fit: cover;
    }
  `,
})
export class Thumbnail {
  readonly source = input.required<string>();
  readonly size = input(40);
  readonly loaded = output<string>();
  readonly failed = output<string>();
  protected readonly missing = mdiImageBrokenVariant;
  protected readonly url = signal('');
  protected readonly broken = signal(false);
  constructor() {
    effect((onCleanup) => {
      const value = this.source();
      let active = true;
      this.broken.set(false);
      this.url.set('');
      const timer = setTimeout(() => {
        void mediaUrl(value, 'image').then(
          (url) => {
            if (active) this.url.set(url);
          },
          () => {
            if (active) this.fail();
          },
        );
      }, 100);
      onCleanup(() => {
        active = false;
        clearTimeout(timer);
      });
    });
  }
  protected fail() {
    this.broken.set(true);
    this.url.set('');
    this.failed.emit(this.source());
  }
}
