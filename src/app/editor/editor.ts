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
  prepare,
  webUrl,
  progress,
  canMove,
  preparationLocked,
  placeInPhase,
} from './editor-state';
import { FieldValues } from './field-values';
import { TagsEditor } from './tags-editor';

@Component({
  selector: 'app-editor',
  imports: [FormsModule, Icon, IconPicker, FieldValues, TagsEditor],
  templateUrl: './editor.html',
  styleUrl: './editor.scss',
})
export class Editor implements OnChanges {
  readonly document = input.required<Document>();
  readonly tagOptions = input<string[]>([]);
  readonly tagsEditor = viewChild.required(TagsEditor);
  readonly saving = input(false);
  readonly error = input('');
  readonly save = output<Document>();
  readonly back = output<void>();
  readonly dirty = output<boolean>();

  readonly icons = {
    back: mdiArrowLeft,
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
  };
  readonly channels: Record<Channel, string> = {
    nexus: 'Nexus Mods',
    youtube: 'YouTube',
    instagram: 'Instagram',
    tiktok: 'TikTok',
    other: 'Autre',
  };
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
  readonly phases = { preparation: 'Préparation', publication: 'Publication' };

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

  get preparationLocked() {
    return preparationLocked(this.draft.steps);
  }

  get links() {
    return this.draft.steps
      .slice(0, this.active)
      .filter((step) => step.done && step.proofKind === 'url' && webUrl(step.proof));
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
      this.draft = structuredClone(current);
      this.modified = false;
      this.dateIncomplete = false;
      this.warning.set('');
      if (!same || this.advance) {
        this.active = this.completed < current.steps.length ? this.completed : 0;
        if (this.advance && same && this.completed === current.steps.length) {
          this.active = Math.max(0, this.completed - 1);
        }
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
    if (!this.tagsEditor().commit()) {
      this.warning.set(this.tagsEditor().error);
      this.tagsEditor().focus();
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
    this.ask(
      'Rouvrir cette étape ?',
      'Cette étape et les suivantes repasseront en attente. Le contenu et les preuves seront conservés.',
      'Rouvrir et enregistrer',
      () => this.submit('reopen'),
    );
  }

  select(index: number) {
    this.active = index;
    this.setup = this.draft.kind === 'template';
  }

  addStep(phase: Step['phase']) {
    if (phase === 'preparation' && this.preparationLocked) return;
    const step: Step = {
      id: crypto.randomUUID(),
      title: '',
      phase,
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
    if (step.phase === phase || handled(step)) return;
    if (phase === 'preparation' && this.preparationLocked) return;
    this.active = placeInPhase(this.draft.steps, step, phase);
    this.changed();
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
    this.ask(
      'Retirer cette étape ?',
      'Ses champs et leur contenu seront retirés du plan.',
      'Retirer',
      () => {
        if (this.draft.steps[this.active] !== step) return;
        this.draft.steps.splice(this.active, 1);
        this.select(Math.max(0, Math.min(this.active, this.draft.steps.length - 1)));
        this.changed();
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
