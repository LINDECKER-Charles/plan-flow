import { Component, computed, effect, input, signal } from '@angular/core';
import { mdiClose, mdiImageBrokenVariant, mdiMagnifyPlusOutline } from '@mdi/js';
import { Icon } from './icon';
import { mediaUrl, type MediaKind } from './media';
import { webUrl } from './editor/editor-state';

@Component({
  selector: 'app-media-preview',
  imports: [Icon],
  templateUrl: './media-preview.html',
  styleUrl: './media-preview.scss',
})
export class MediaPreview {
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly kind = input.required<MediaKind>();
  readonly icons = {
    close: mdiClose,
    enlarge: mdiMagnifyPlusOutline,
    missing: mdiImageBrokenVariant,
  };
  readonly src = signal('');
  readonly error = signal('');
  readonly dimensions = signal('');
  readonly enlarged = signal(false);
  readonly name = computed(() => {
    const value = this.value().trim();
    if (!webUrl(value)) return value.split(/[\\/]/).at(-1);
    const url = new URL(value);
    const filename = url.pathname.split('/').at(-1) || url.hostname;
    try {
      return decodeURIComponent(filename);
    } catch {
      return filename;
    }
  });

  constructor() {
    effect((onCleanup) => {
      const value = this.value().trim();
      const kind = this.kind();
      this.src.set('');
      this.error.set('');
      this.dimensions.set('');
      this.enlarged.set(false);
      let active = true;
      const timer = setTimeout(async () => {
        try {
          const url = await mediaUrl(value, kind);
          if (active) this.src.set(url);
        } catch (e) {
          if (active) this.error.set(e instanceof Error ? e.message : String(e));
        }
      }, 250);
      onCleanup(() => {
        active = false;
        clearTimeout(timer);
      });
    });
  }

  unavailable() {
    const subject = this.kind() === 'image' ? 'Image indisponible.' : 'Lecture impossible.';
    this.error.set(
      subject +
        (webUrl(this.value().trim())
          ? ' Vérifiez que le lien mène directement à un fichier dans un format compatible.'
          : ' Vérifiez le fichier et son format.'),
    );
  }
}
