import { Component, computed, input, model, output, signal } from '@angular/core';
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
  mdiPencilOutline,
  mdiTagMultipleOutline,
} from '@mdi/js';
import { Icon } from '../icon';
import { matchesTag, tagNames, TagFilter } from '../tag-filter';
import { Thumbnail } from '../thumbnail';
import { displayDate, status, handled, phaseCounts } from '../documents';
import type { Document } from '../model';

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

@Component({
  selector: 'app-library',
  imports: [Icon, Thumbnail, TagFilter],
  templateUrl: './library.html',
  styleUrl: './library.scss',
})
export class Library {
  readonly documents = input.required<readonly Document[]>();
  readonly kind = input.required<Document['kind']>();
  readonly tag = model('');
  readonly grouped = model(false);
  protected readonly groupIcon = mdiTagMultipleOutline;
  protected readonly tags = computed(() => tagNames(this.documents()));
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
    mdiPencilOutline,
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
    this.template() ? [] : ['Sans date', 'Planifiée', 'En cours', 'Terminée'],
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
        done: doc.steps.filter(handled).length,
        skipped: doc.steps.filter((s) => s.skipped).length,
        counts: phaseCounts(doc),
        search: normalize(
          [
            doc.title,
            doc.notes,
            ...doc.tags,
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
      (row) =>
        (this.template() || matchesTag(row.doc, this.tag())) &&
        (!state || state === row.state) &&
        row.search.includes(term),
    );
  });

  protected readonly groups = computed(() => {
    const rows = this.visible();
    if (!rows.length) return [];
    if (this.template() || !this.grouped() || this.tag()) return [{ key: 'list', title: '', rows }];
    const byTag = new Map<string, typeof rows>();
    for (const row of rows) {
      for (const tag of row.doc.tags.length ? row.doc.tags : ['']) {
        const key = tag.toLowerCase();
        if (!byTag.has(key)) byTag.set(key, []);
        byTag.get(key)!.push(row);
      }
    }
    return [...this.tags(), ''].flatMap((title) => {
      const key = title.toLowerCase();
      const items = byTag.get(key);
      return items ? [{ key, title: title || 'Sans tag', rows: items }] : [];
    });
  });
  protected reset() {
    if (!this.template()) this.tag.set('');
    this.query.set('');
    this.filter.set('');
  }
}
