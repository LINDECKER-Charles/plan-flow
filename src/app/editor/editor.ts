import {
  Component,
  ElementRef,
  OnChanges,
  SimpleChanges,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  mdiAlertCircleOutline,
  mdiArrowDown,
  mdiBookOpenPageVariantOutline,
  mdiArrowLeft,
  mdiArrowUp,
  mdiCalendarRemoveOutline,
  mdiCheck,
  mdiCheckCircle,
  mdiContentSaveOutline,
  mdiDeleteOutline,
  mdiClipboardListOutline,
  mdiBullhornOutline,
  mdiSkipNext,
  mdiSkipNextCircleOutline,
  mdiOpenInNew,
  mdiLockOutline,
  mdiLinkVariant,
  mdiPlus,
  mdiTuneVariant,
  mdiUndoVariant,
} from '@mdi/js';
import { Icon } from '../icon';
import { handled } from '../documents';
import { IconPicker } from '../icon-picker';
import { openUrl } from '../ipc';
import type { Channel, Document, Field, FieldKind, Step } from '../model';
import {
  type Action,
  channels,
  phases,
  prepare,
  webUrl,
  progress,
  canMove,
  StepGraph,
  placeInPhase,
} from './editor-state';
import { FieldValues } from './field-values';
import { PublicationReview } from './publication-review';
import { TagsEditor } from './tags-editor';

@Component({
  selector: 'app-editor',
  imports: [FormsModule, Icon, IconPicker, FieldValues, TagsEditor, PublicationReview],
  templateUrl: './editor.html',
  styleUrl: './editor.scss',
})
export class Editor implements OnChanges {
  readonly document = input.required<Document>();
  readonly initialStep = input<string | null>(null);
  readonly tagOptions = input<string[]>([]);
  readonly tagsEditor = viewChild(TagsEditor);
  readonly saving = input(false);
  readonly error = input('');
  readonly save = output<Document>();
  readonly back = output<void>();
  readonly dirty = output<boolean>();

  readonly icons = {
    back: mdiArrowLeft,
    review: mdiBookOpenPageVariantOutline,
    save: mdiContentSaveOutline,
    skip: mdiSkipNext,
    skipped: mdiSkipNextCircleOutline,
    preparation: mdiClipboardListOutline,
    publication: mdiBullhornOutline,
    add: mdiPlus,
    done: mdiCheckCircle,
    up: mdiArrowUp,
    down: mdiArrowDown,
    remove: mdiDeleteOutline,
    setup: mdiTuneVariant,
    finish: mdiCheck,
    undo: mdiUndoVariant,
    alert: mdiAlertCircleOutline,
    unschedule: mdiCalendarRemoveOutline,
    open: mdiOpenInNew,
    blocked: mdiLockOutline,
    link: mdiLinkVariant,
  };
  readonly channels = channels;
  readonly channelKeys = Object.keys(this.channels) as Channel[];
  readonly kinds: Record<FieldKind, string> = {
    text: 'Texte',
    url: 'Lien',
    image: 'Image',
    video: 'Vidéo',
    file: 'Fichier',
  };
  readonly kindKeys = Object.keys(this.kinds) as FieldKind[];
  readonly webUrl = webUrl;
  readonly progress = progress;
  readonly handled = handled;
  readonly canMove = canMove;
  readonly phases = phases;
  reviewing = false;

  get groups() {
    const phases = ['preparation', 'publication'] as const;
    const steps = this.draft.steps;
    const split = steps.findLastIndex((step) => step.phase === 'preparation') + 1;
    return phases.map((phase) => {
      const offset = phase === 'preparation' ? 0 : split;
      const items = steps.slice(offset, phase === 'preparation' ? split : steps.length);
      return { phase, offset, items, count: items.filter(handled).length };
    });
  }

  get graph() {
    return new StepGraph(this.draft.steps);
  }

  get links() {
    const current = this.draft.steps[this.active];
    const seen = new Set<string>();
    return this.draft.steps.filter((step) => {
      const url = step.proof.trim();
      if (
        step === current ||
        !step.done ||
        step.proofKind !== 'url' ||
        !webUrl(url) ||
        seen.has(url)
      ) {
        return false;
      }
      seen.add(url);
      return true;
    });
  }

  preparedMedia(field: Field) {
    if (field.kind === 'text' || field.kind === 'url') return [];
    const values = this.draft.steps
      .filter((step) => step.phase === 'preparation' && step.done)
      .flatMap((step) => step.fields)
      .filter((source) => source.kind === field.kind)
      .flatMap((source) => source.values.map((value) => value.trim()))
      .filter((value) => value && !field.values.some((v) => v.trim() === value));
    return [...new Set(values)];
  }

  connectionsChanged() {
    this.graph.clearInvalidSources();
    this.changed();
  }

  toggleDependency(step: Step, candidate: Step) {
    if (handled(step)) return;
    if (step.dependsOn.includes(candidate.id)) {
      step.dependsOn = step.dependsOn.filter((id) => id !== candidate.id);
    } else if (this.graph.choices(step).includes(candidate)) {
      step.dependsOn = [...step.dependsOn, candidate.id];
    }
    this.connectionsChanged();
  }

  readonly warning = signal('');
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  confirmation?: { title: string; detail: string; label: string; accept: () => void };
  draft!: Document;
  active = 0;
  setup = false;
  modified = false;
  dateIncomplete = false;
  private advance = false;

  get completed(): number {
    return this.draft.steps.filter(handled).length;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['document']) {
      const current = this.document();
      const same = current.id === this.draft?.id;
      this.reviewing = false;
      this.draft = structuredClone(current);
      this.modified = false;
      this.dateIncomplete = false;
      this.warning.set('');
      if (!same || this.advance) {
        const requested = !same
          ? current.steps.findIndex((step) => step.id === this.initialStep())
          : -1;
        const ready = requested >= 0 ? requested : this.graph.firstReady();
        this.active = current.kind === 'template' ? 0 : ready >= 0 ? ready : same ? this.active : 0;
        this.setup = current.kind === 'template';
      } else {
        this.active = Math.min(this.active, Math.max(0, current.steps.length - 1));
      }
      this.advance = false;
      this.dirty.emit(false);
    }
    if (changes['error'] && this.error()) this.advance = false;
  }

  changed() {
    this.warning.set('');
    if (!this.modified) {
      this.modified = true;
      this.dirty.emit(true);
    }
  }

  setDate(control: HTMLInputElement) {
    this.dateIncomplete = !control.validity.valid;
    if (!this.dateIncomplete) this.draft.scheduledAt = control.value || null;
    this.changed();
  }

  submit(action: Action = 'save') {
    if (this.saving()) return;
    const tags = this.tagsEditor();
    if (tags && !tags.commit()) {
      this.warning.set(tags.error);
      tags.focus();
      return;
    }
    if (this.dateIncomplete) {
      this.warning.set('Complétez la date et l’heure ou effacez la programmation.');
      return;
    }
    const result = prepare(this.draft, action, this.active);
    if ('message' in result) {
      this.warning.set(result.message);
      if (result.step !== undefined) {
        this.active = result.step;
        this.setup = !!result.setup;
      }
      return;
    }
    this.warning.set('');
    this.advance = action === 'finish' || action === 'skip';
    this.save.emit(result);
  }

  ask(title: string, detail: string, label: string, accept: () => void) {
    this.confirmation = { title, detail, label, accept };
    this.dialog().nativeElement.showModal();
  }

  reopen() {
    const step = this.draft.steps[this.active];
    if (!step || !handled(step)) return;
    const affected = [...this.graph.branch(step)].filter((s) => s !== step && handled(s));
    const detail = affected.length
      ? 'Les étapes qui en dépendent seront aussi rouvertes : ' +
        affected.map((s) => s.title).join(', ') +
        '.'
      : 'Seule cette étape repassera en attente.';
    this.ask(
      'Rouvrir cette étape ?',
      detail + ' Le contenu et les preuves seront conservés.',
      'Rouvrir et enregistrer',
      () => this.submit('reopen'),
    );
  }

  select(index: number) {
    this.active = index;
    this.setup = this.draft.kind === 'template';
  }

  addStep(phase: Step['phase']) {
    const step: Step = {
      id: crypto.randomUUID(),
      title: '',
      phase,
      dependsOn: [],
      optional: false,
      skipped: false,
      channel: 'other',
      proofKind: phase === 'preparation' ? 'text' : 'url',
      fields: [],
      proof: '',
      done: false,
      doneBy: null,
      doneAt: null,
    };
    this.active = placeInPhase(this.draft.steps, step, phase);
    this.setup = true;
    this.changed();
  }

  changePhase(step: Step, phase: Step['phase']) {
    if (step.phase === phase || handled(step) || this.graph.phaseConflict(step, phase)) return;
    this.active = placeInPhase(this.draft.steps, step, phase);
    this.connectionsChanged();
  }

  move(delta: -1 | 1) {
    const steps = this.draft.steps;
    const step = steps[this.active];
    if (!step || !canMove(steps, this.active, delta)) return;
    steps.splice(this.active, 1);
    this.active += delta;
    steps.splice(this.active, 0, step);
    this.changed();
  }

  removeStep() {
    const step = this.draft.steps[this.active];
    if (!step || handled(step)) return;
    const affected = this.draft.steps.filter((s) => s.dependsOn.includes(step.id));
    const detail = affected.length
      ? ' Elle sera aussi retirée des prérequis de ' + affected.map((s) => s.title).join(', ') + '.'
      : '';
    this.ask(
      'Retirer cette étape ?',
      'Ses champs et leur contenu seront retirés du plan.' + detail,
      'Retirer',
      () => {
        if (this.draft.steps[this.active] !== step) return;
        this.draft.steps.splice(this.active, 1);
        for (const child of affected) {
          child.dependsOn = child.dependsOn.filter((id) => id !== step.id);
        }
        this.select(Math.max(0, Math.min(this.active, this.draft.steps.length - 1)));
        this.connectionsChanged();
      },
    );
  }

  addField(step: Step) {
    step.fields.push({
      id: crypto.randomUUID(),
      label: '',
      kind: 'text',
      min: 1,
      max: 1,
      values: [],
    });
    this.changed();
  }

  removeField(step: Step, index: number) {
    const remove = () => {
      step.fields.splice(index, 1);
      this.changed();
    };
    if (step.fields[index]?.values.some((v) => v.trim())) {
      this.ask(
        'Retirer ce champ ?',
        'Toutes ses valeurs seront retirées avec lui.',
        'Retirer',
        remove,
      );
    } else remove();
  }

  removeValue(field: Field, index: number) {
    const remove = () => {
      field.values.splice(index, 1);
      this.changed();
    };
    if (field.values[index]?.trim()) {
      const detail =
        field.kind === 'text' || field.kind === 'url'
          ? 'Le contenu de cette valeur sera supprimé.'
          : 'Le fichier d’origine restera sur votre appareil.';
      this.ask('Retirer cette valeur ?', detail, 'Retirer', remove);
    } else remove();
  }

  async visit(value: string) {
    try {
      await openUrl(value.trim());
    } catch (e) {
      this.warning.set('Ouverture du lien impossible. ' + String(e));
    }
  }
}
