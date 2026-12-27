import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { IonApp } from '@ionic/angular';
import {
  mdiCalendarMonth,
  mdiFileMultiple,
  mdiViewList,
  mdiConsole,
  mdiRefresh,
  mdiClose,
  mdiHistory,
  mdiPlus,
  mdiContentCopy,
  mdiOpenInNew,
  mdiCalendarPlus,
  mdiFileOutline,
  mdiArrowRight,
} from '@mdi/js';

import { tagNames, matchesTag } from './tag-filter';
import { Calendar } from './calendar/calendar';
import { localDay } from './calendar/month';
import { Editor } from './editor/editor';
import { Library } from './library/library';
import { Icon } from './icon';
import { ButtonTooltips } from './button-tooltips';
import { Thumbnail } from './thumbnail';
import { desktop, guardWindow, repository, openUrl } from './ipc';
import { displayDate, duplicate, empty, moveDate } from './documents';
import type { Document, HistoryEntry } from './model';

const pages = [
  { id: 'calendar', label: 'Calendrier', icon: mdiCalendarMonth },
  { id: 'publication', label: 'Publications', icon: mdiViewList },
  { id: 'template', label: 'Modèles', icon: mdiFileMultiple },
  { id: 'agents', label: 'Agents', icon: mdiConsole },
] as const;
type Page = (typeof pages)[number]['id'];
type Panel = 'plan' | 'history' | 'remove' | 'discard';

@Component({
  selector: 'app-root',
  imports: [IonApp, Calendar, Editor, Icon, Library, ButtonTooltips, Thumbnail],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly pages = pages;
  readonly icons = {
    mdiRefresh,
    mdiClose,
    mdiHistory,
    mdiPlus,
    mdiContentCopy,
    mdiOpenInNew,
    mdiCalendarPlus,
    mdiFileOutline,
    mdiArrowRight,
  };
  readonly desktop = desktop;
  readonly testEdition = signal(false);
  readonly page = signal<Page>('calendar');
  readonly heading = computed(() => pages.find((p) => p.id === this.page())?.label);
  readonly day = signal(localDay(new Date()));
  readonly docs = signal<Document[]>([]);
  readonly tags = computed(() => tagNames(this.publications()));
  readonly tag = signal('');
  readonly grouped = signal(false);
  readonly tracking = signal(false);
  readonly trackingPhase = signal('');
  readonly statusFilter = signal('');
  readonly initialStep = signal<string | null>(null);
  readonly publications = computed(() => this.docs().filter((d) => d.kind === 'publication'));
  readonly models = computed(() => this.docs().filter((d) => d.kind === 'template'));
  readonly drafts = computed(() => this.publications().filter((d) => !d.scheduledAt));
  readonly current = signal<Document | null>(null);
  readonly editError = signal('');
  readonly problem = signal('');
  readonly busy = signal(false);
  readonly ready = signal(false);
  readonly reading = signal(false);
  readonly notice = signal('');
  readonly paths = signal<[string, string]>(['', '']);
  readonly historyEvents = signal<HistoryEntry[]>([]);
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly outlet = viewChild.required<ElementRef<HTMLElement>>('outlet');
  readonly panel = signal<Panel>('plan');
  readonly target = signal<Document | null>(null);
  readonly date = signal<string | null>(null);
  readonly displayDate = displayDate;
  readonly commands = computed(() => {
    const exe = this.paths()[1].replaceAll("'", "''");
    const db = this.paths()[0].replaceAll("'", "''");
    const command = "& '" + exe + "' --db '" + db + "' --actor ";
    return [command + 'Codex due', command + 'Claude list'];
  });
  readonly actions: Record<string, string> = {
    create: 'Création',
    update: 'Modification',
    freeze: 'Ancien verrouillage',
    delete: 'Suppression',
  };
  readonly stale = computed(() => {
    const d = this.current();
    return !!d?.rev && this.docs().find((x) => x.id === d.id)?.rev !== d.rev;
  });
  readonly dirty = signal(false);
  private discard?: () => void;
  private timer?: number;
  private version = 0;

  constructor() {
    if (desktop)
      void import('@tauri-apps/api/app')
        .then((api) => api.getIdentifier())
        .then((id) => {
          this.testEdition.set(id.endsWith('.test'));
          if (this.testEdition()) document.title = 'Plan Flow Test';
        });
    void this.refresh();
    void repository
      .paths()
      .then((data) => this.paths.set(data))
      .catch((e) => this.problem.set(String(e)));
    void guardWindow(() => {
      if (this.busy()) return false;
      if (!this.dirty()) return true;
      if (desktop) {
        this.dialog().nativeElement.close();
        this.confirmLeave(() => {
          void import('@tauri-apps/api/window').then((m) => m.getCurrentWindow().destroy());
        });
      }
      return false;
    }).catch((e) => this.problem.set(String(e)));
    const poll = window.setInterval(() => {
      if (!document.hidden) void this.refresh();
    }, 5000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(poll);
      clearTimeout(this.timer);
    });
  }

  async refresh(manual = false) {
    if (this.reading() || this.busy()) return;
    this.reading.set(true);
    const v = this.version;
    try {
      const docs = await repository.list();
      if (v !== this.version) return;
      if (
        !this.ready() ||
        docs.length !== this.docs().length ||
        docs.some((d, i) => this.docs()[i]?.id !== d.id || this.docs()[i]?.rev !== d.rev)
      ) {
        this.docs.set(docs);
      }
      const edit = this.current();
      if (edit?.rev && !this.dirty() && this.stale()) {
        const changed = docs.find((d) => d.id === edit.id);
        if (changed) this.open(changed, false);
        else this.go(this.page());
        this.toast(changed ? 'Mise à jour externe chargée' : 'Le document a été supprimé.');
      }
      this.ready.set(true);
      this.problem.set('');
      if (manual) this.toast('Données actualisées');
    } catch (e) {
      this.problem.set('Lecture impossible. ' + String(e));
    } finally {
      this.reading.set(false);
    }
  }

  private toast(message: string) {
    clearTimeout(this.timer);
    this.notice.set(message);
    this.timer = window.setTimeout(() => this.notice.set(''), 3000);
  }

  go(page: Page) {
    this.confirmLeave(() => {
      this.current.set(null);
      this.page.set(page);
      this.editError.set('');
      this.outlet().nativeElement.scrollTop = 0;
    });
  }

  open(doc: Document, scroll = true, step: string | null = null) {
    this.initialStep.set(step);
    this.close();
    this.current.set(doc);
    this.dirty.set(false);
    this.editError.set('');
    if (scroll) this.outlet().nativeElement.scrollTop = 0;
  }

  private confirmLeave(run: () => void) {
    if (this.busy()) return;
    if (!this.dirty()) {
      run();
      return;
    }
    this.discard = run;
    this.show('discard');
  }

  leave() {
    this.dirty.set(false);
    this.close();
    this.discard?.();
  }

  reload() {
    this.confirmLeave(() => {
      const fresh = this.docs().find((d) => d.id === this.current()?.id);
      if (fresh) this.open(fresh);
      else this.go(this.page());
    });
  }

  newTemplate() {
    this.open(empty('template'));
  }
  clone(doc: Document, kind = doc.kind) {
    if (this.dirty() || this.busy()) return;
    const copy = duplicate(doc, kind);
    if (kind === 'template' && doc.kind === 'publication') {
      copy.title = doc.title + ' (modèle)';
      this.page.set('template');
    }
    this.open(copy);
  }
  plan(day: string | null) {
    this.date.set(day);
    this.show('plan');
  }
  start(template?: Document) {
    const doc = template ? duplicate(template, 'publication') : empty('publication');
    if (this.tag() && !matchesTag(doc, this.tag()) && doc.tags.length < 32)
      doc.tags.push(this.tag());
    const day = this.date();
    this.open(day ? moveDate(doc, day) : doc);
  }
  use(template: Document) {
    if (this.dirty() || this.busy()) return;
    this.date.set(null);
    this.page.set('publication');
    this.start(template);
  }

  async persist(doc: Document, edit = true) {
    if (this.busy()) return;
    this.busy.set(true);
    this.version++;
    this.editError.set('');
    try {
      const saved = await repository.save(doc);
      this.docs.update((docs) => [saved, ...docs.filter((d) => d.id !== saved.id)]);
      if (saved.kind === 'publication' && !matchesTag(saved, this.tag())) this.tag.set('');
      if (saved.scheduledAt) this.day.set(saved.scheduledAt.slice(0, 10));
      if (edit) this.open(saved, false);
      this.toast(
        edit
          ? 'Modifications enregistrées'
          : 'Publication déplacée au ' + displayDate(saved.scheduledAt!),
      );
    } catch (e) {
      if (edit) this.editError.set(String(e));
      else this.toast('Déplacement impossible. ' + String(e));
    } finally {
      this.busy.set(false);
    }
  }

  move(event: { doc: Document; day: string }) {
    void this.persist(moveDate(event.doc, event.day), false);
  }
  show(panel: Panel, doc: Document | null = null) {
    this.panel.set(panel);
    this.target.set(doc);
    this.dialog().nativeElement.showModal();
  }
  close() {
    this.dialog().nativeElement.close();
  }
  async remove() {
    const doc = this.target();
    if (!doc || this.busy()) return;
    this.busy.set(true);
    this.version++;
    this.close();
    try {
      await repository.delete(doc);
      this.docs.update((docs) => docs.filter((d) => d.id !== doc.id));
      this.toast('Document supprimé');
    } catch (e) {
      this.toast('Suppression impossible. ' + String(e));
    } finally {
      this.busy.set(false);
    }
  }
  async history(doc: Document) {
    try {
      this.historyEvents.set(await repository.history(doc.id));
      this.show('history', doc);
    } catch (e) {
      this.toast('Historique indisponible. ' + String(e));
    }
  }
  async copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      this.toast('Copié dans le presse-papiers');
    } catch {
      this.toast('Copie impossible. Sélectionnez le texte manuellement.');
    }
  }
  async guide() {
    try {
      await openUrl('https://github.com/LINDECKER-Charles/plan-flow/blob/main/docs/cli.md');
    } catch (e) {
      this.toast(String(e));
    }
  }
}
