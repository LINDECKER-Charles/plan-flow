import { Component, computed, input, model, output, signal } from '@angular/core';
import {
  mdiChevronLeft,
  mdiChevronRight,
  mdiPlus,
  mdiPuzzle,
  mdiYoutube,
  mdiInstagram,
  mdiMusicNote,
  mdiDotsHorizontal,
  mdiCalendarBlankOutline,
  mdiCalendarPlus,
  mdiCalendarClock,
} from '@mdi/js';
import { handled, phaseCounts } from '../documents';
import { matchesTag, TagFilter } from '../tag-filter';
import { Thumbnail } from '../thumbnail';
import { Icon } from '../icon';
import type { Document } from '../model';
import { asDate, localDay, monthGrid, shiftMonth } from './month';

const monthName = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const dayName = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

function entry(doc: Document) {
  const done = doc.steps.filter(handled).length;
  return {
    doc,
    time: doc.scheduledAt?.slice(11, 16),
    channels: [...new Set(doc.steps.map((step) => step.channel))].filter(
      (c, _, all) => c !== 'other' || all.length === 1,
    ),
    done,
    phases: phaseCounts(doc),
    complete: done > 0 && done === doc.steps.length,
  };
}

@Component({
  selector: 'app-calendar',
  imports: [Icon, Thumbnail, TagFilter],
  templateUrl: './calendar.html',
  styleUrl: './calendar.scss',
})
export class Calendar {
  readonly publications = input.required<readonly Document[]>();
  readonly tag = model('');
  readonly day = input.required<string>();
  readonly dayChange = output<string>();
  readonly open = output<Document>();
  readonly create = output<string>();
  readonly draft = output<void>();
  readonly move = output<{ doc: Document; day: string }>();

  protected readonly icons = {
    mdiChevronLeft,
    mdiChevronRight,
    mdiPlus,
    mdiCalendarBlankOutline,
    mdiCalendarPlus,
    mdiCalendarClock,
    nexus: mdiPuzzle,
    youtube: mdiYoutube,
    instagram: mdiInstagram,
    tiktok: mdiMusicNote,
    other: mdiDotsHorizontal,
  };
  protected readonly names = {
    nexus: 'Nexus Mods',
    youtube: 'YouTube',
    instagram: 'Instagram',
    tiktok: 'TikTok',
    other: 'Autre',
  };
  protected readonly weekdays = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
  protected readonly today = signal(localDay(new Date()));
  protected readonly over = signal('');
  protected readonly month = computed(() => monthName.format(asDate(this.day())));
  protected readonly label = computed(() => dayName.format(asDate(this.day())));
  protected readonly byDate = computed(() => {
    const groups = new Map<string, ReturnType<typeof entry>[]>();
    for (const doc of this.publications()) {
      if (!matchesTag(doc, this.tag())) continue;
      const date = doc.scheduledAt?.slice(0, 10) ?? '';
      const items = groups.get(date) ?? [];
      items.push(entry(doc));
      groups.set(date, items);
    }
    for (const items of groups.values()) {
      items.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
    }
    return groups;
  });
  protected readonly days = computed(() =>
    monthGrid(this.day()).map((date) => ({
      date,
      number: Number(date.slice(-2)),
      label: dayName.format(asDate(date)),
      outside: !date.startsWith(this.day().slice(0, 7)),
      items: this.byDate().get(date) ?? [],
    })),
  );
  protected readonly summary = computed(() => {
    const items = this.days()
      .filter((d) => !d.outside)
      .flatMap((d) => d.items);
    const complete = items.filter((item) => item.complete).length;
    return { complete, pending: items.length - complete };
  });
  protected readonly drafts = computed(() => this.byDate().get('') ?? []);
  protected readonly selected = computed(() => this.byDate().get(this.day()) ?? []);
  private dragged?: Document;

  protected navigate(delta: number) {
    this.dayChange.emit(shiftMonth(this.day(), delta));
  }

  protected goToday() {
    this.today.set(localDay(new Date()));
    this.dayChange.emit(this.today());
  }

  protected start(event: DragEvent, doc: Document) {
    this.dragged = doc;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', doc.id);
    }
  }

  protected hover(event: DragEvent, day: string) {
    if (!this.dragged) return;
    event.preventDefault();
    const sameDay = this.dragged.scheduledAt?.slice(0, 10) === day;
    if (event.dataTransfer) event.dataTransfer.dropEffect = sameDay ? 'none' : 'move';
    this.over.set(sameDay ? '' : day);
  }

  protected leave(event: DragEvent) {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) {
      this.over.set('');
    }
  }

  protected drop(event: DragEvent, day: string) {
    event.preventDefault();
    if (this.dragged) this.schedule(this.dragged, day);
    this.end();
  }

  protected end() {
    this.over.set('');
    this.dragged = undefined;
  }

  protected schedule(doc: Document, day: string) {
    if (doc.scheduledAt?.slice(0, 10) !== day) {
      this.move.emit({ doc, day });
    }
  }
}
