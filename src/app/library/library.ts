import { Component, computed, input, output, signal } from '@angular/core';
import {
  mdiPlus,
  mdiMagnify,
  mdiContentCopy,
  mdiHistory,
  mdiDeleteOutline,
  mdiFileDocumentMultipleOutline,
  mdiPuzzle,
  mdiYoutube,
  mdiInstagram,
  mdiMusicNote,
  mdiDotsHorizontal,
  mdiCalendarPlus,
} from '@mdi/js';
import { Icon } from '../icon';
import { displayDate, status } from '../documents';
import type { Document } from '../model';

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

@Component({
  selector: 'app-library',
  imports: [Icon],
  templateUrl: './library.html',
  styleUrl: './library.scss',
})
export class Library {
  readonly documents = input.required<readonly Document[]>();
  readonly kind = input.required<Document['kind']>();
  readonly create = output<void>();
  readonly open = output<Document>();
  readonly use = output<Document>();
  readonly duplicate = output<Document>();
  readonly remove = output<Document>();
  readonly convert = output<Document>();
  readonly history = output<Document>();

  protected readonly icons = {
    mdiPlus,
    mdiMagnify,
    mdiContentCopy,
    mdiHistory,
    mdiDeleteOutline,
    mdiFileDocumentMultipleOutline,
    mdiCalendarPlus,
    nexus: mdiPuzzle,
    youtube: mdiYoutube,
    instagram: mdiInstagram,
    tiktok: mdiMusicNote,
    other: mdiDotsHorizontal,
  };
  protected readonly channels = {
    nexus: 'Nexus Mods',
    youtube: 'YouTube',
    instagram: 'Instagram',
    tiktok: 'TikTok',
    other: 'Autre',
  };
  protected readonly template = computed(() => this.kind() === 'template');
  protected readonly options = computed(() =>
    this.template() ? ['Modifiable', 'Figé'] : ['Sans date', 'Planifiée', 'En cours', 'Terminée'],
  );
  protected readonly query = signal('');
  protected readonly filter = signal('');
  protected readonly rows = computed(() =>
    this.documents().map((doc) => {
      const channels = [...new Set(doc.steps.map((step) => step.channel))].filter(
        (c, _, all) => c !== 'other' || all.length === 1,
      );
      return {
        doc,
        channels,
        state: status(doc),
        date: doc.scheduledAt ? displayDate(doc.scheduledAt) : 'Sans date',
        done: doc.steps.filter((step) => step.done).length,
        search: normalize(
          [
            doc.title,
            doc.notes,
            ...channels.map((c) => this.channels[c]),
            ...doc.steps.map((step) => step.title),
          ].join(' '),
        ),
      };
    }),
  );
  protected readonly visible = computed(() => {
    const term = normalize(this.query().trim());
    const state = this.options().includes(this.filter()) ? this.filter() : '';
    return this.rows().filter(
      (row) => (!state || state === row.state) && row.search.includes(term),
    );
  });

  protected reset() {
    this.query.set('');
    this.filter.set('');
  }
}
