import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  mdiClose,
  mdiFileDocumentOutline,
  mdiFileVideoOutline,
  mdiFolderOpenOutline,
  mdiImageOutline,
  mdiLinkVariant,
  mdiOpenInNew,
  mdiPlus,
  mdiTextBoxOutline,
} from '@mdi/js';
import { Icon } from '../icon';
import { MediaPreview } from '../media-preview';
import { openUrl, pickFiles } from '../ipc';
import type { Field, Step } from '../model';
import { containsLink, requirement, webUrl } from './editor-state';

@Component({
  selector: 'app-field-values',
  imports: [FormsModule, Icon, MediaPreview],
  templateUrl: './field-values.html',
  styleUrl: './field-values.scss',
})
export class FieldValues {
  readonly field = input.required<Field>();
  readonly media = input<string[]>([]);
  readonly links = input<Step[]>([]);
  readonly changed = output<void>();
  readonly remove = output<number>();
  readonly error = signal('');
  readonly picking = signal(false);
  readonly webUrl = webUrl;
  readonly requirement = requirement;
  readonly icons = {
    image: mdiImageOutline,
    video: mdiFileVideoOutline,
    file: mdiFileDocumentOutline,
    url: mdiLinkVariant,
    text: mdiTextBoxOutline,
    folder: mdiFolderOpenOutline,
    add: mdiPlus,
    close: mdiClose,
    open: mdiOpenInNew,
  };

  fileName(value: string) {
    return value.split(/[\\/]/).at(-1) || value;
  }

  reuse(value: string) {
    const field = this.field();
    const values = field.values.filter((v) => v.trim());
    if (
      values.some((v) => v.trim() === value) ||
      (field.max !== null && values.length >= field.max)
    )
      return;
    field.values = [...values, value];
    this.error.set('');
    this.changed.emit();
  }

  hasLink(link: string) {
    return this.field().values.some((value) => containsLink(value, link));
  }

  insert(index: number, link: string) {
    const field = this.field();
    const previous = field.values[index] ?? '';
    link = link.trim();
    if (!link || this.hasLink(link)) return;
    if (field.kind === 'url' && previous.trim()) return;
    this.setValue(index, previous.trim() ? previous.trimEnd() + '\n' + link : link);
  }

  setValue(index: number, value: string) {
    this.field().values[index] = value;
    this.error.set('');
    this.changed.emit();
  }

  async browse(replace?: number) {
    const field = this.field();
    this.error.set('');
    this.picking.set(true);
    try {
      const current = field.values.filter((v) => v.trim());
      const room =
        replace !== undefined ? 1 : field.max === null ? Infinity : field.max - current.length;
      const paths = await pickFiles(field.kind, room > 1);
      if (!paths.length || this.field() !== field) return;
      if (paths.length > room) {
        this.error.set(
          'Sélection trop longue. Nombre de fichiers encore possibles : ' + room + '.',
        );
        return;
      }
      if (replace !== undefined) field.values.splice(replace, 1, ...paths);
      else field.values = current.concat(paths);
      this.changed.emit();
    } catch (e) {
      this.error.set('Sélection impossible. ' + String(e));
    } finally {
      this.picking.set(false);
    }
  }

  async visit(value: string) {
    this.error.set('');
    try {
      await openUrl(value.trim());
    } catch (e) {
      this.error.set('Impossible d’ouvrir ce lien. ' + String(e));
    }
  }
}
