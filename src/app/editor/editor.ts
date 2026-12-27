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
  mdiLockOutline,
  mdiOpenInNew,
  mdiPlus,
  mdiTuneVariant,
  mdiUndoVariant,
} from '@mdi/js';
import { Icon } from '../icon';
import { openUrl } from '../ipc';
import type { Channel, Document, Field, FieldKind, Step } from '../model';
import { type Action, prepare, webUrl, progress } from './editor-state';
import { FieldValues } from './field-values';

@Component({
  selector: 'app-editor',
  imports: [FormsModule, Icon, FieldValues],
  templateUrl: './editor.html',
  styleUrl: './editor.scss',
})
export class Editor implements OnChanges {
  readonly document = input.required<Document>();
  readonly saving = input(false);
  readonly error = input('');
  readonly save = output<Document>();
  readonly back = output<void>();
  readonly dirty = output<boolean>();

  readonly icons = {
    back: mdiArrowLeft,
    save: mdiContentSaveOutline,
    freeze: mdiLockOutline,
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
    return this.draft.steps.filter((s) => s.done).length;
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
        this.setup = current.kind === 'template' && !current.frozen;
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
    if (this.saving() || this.draft.frozen) return;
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
    this.advance = action === 'finish';
    this.save.emit(result);
  }

  ask(title: string, detail: string, label: string, accept: () => void) {
    this.confirmation = { title, detail, label, accept };
    this.dialog().nativeElement.showModal();
  }

  freeze() {
    this.ask(
      'Figer ce modèle ?',
      'Les changements seront enregistrés. Pour le modifier ensuite, vous devrez en créer une copie.',
      'Figer le modèle',
      () => this.submit('freeze'),
    );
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
    this.setup = this.draft.kind === 'template' && !this.draft.frozen;
  }

  addStep() {
    this.active =
      this.draft.steps.push({
        id: crypto.randomUUID(),
        title: '',
        channel: 'other',
        proofKind: 'url',
        fields: [],
        proof: '',
        done: false,
        doneBy: null,
        doneAt: null,
      }) - 1;
    this.setup = true;
    this.changed();
  }

  move(delta: number) {
    const target = this.active + delta;
    const steps = this.draft.steps;
    const step = steps[this.active];
    if (!step || step.done || !steps[target] || steps[target]?.done) return;
    steps.splice(this.active, 1);
    steps.splice(target, 0, step);
    this.active = target;
    this.changed();
  }

  removeStep() {
    this.ask(
      'Retirer cette étape ?',
      'Ses champs et leur contenu seront retirés du plan.',
      'Retirer',
      () => {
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
