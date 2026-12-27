import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { mdiClose, mdiFolderOpenOutline, mdiImagePlus, mdiPencil } from '@mdi/js';
import { Icon } from './icon';
import { Thumbnail } from './thumbnail';
import { desktop, pickFiles } from './ipc';
import type { Document } from './model';

export function linkedImages(doc: Document) {
  const values = doc.steps.flatMap((step) =>
    step.fields.filter((field) => field.kind === 'image').flatMap((field) => field.values),
  );
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

@Component({
  selector: 'app-icon-picker',
  imports: [Icon, Thumbnail],
  templateUrl: './icon-picker.html',
  styleUrl: './icon-picker.scss',
})
export class IconPicker {
  readonly document = input.required<Document>();
  readonly changed = output<void>();
  protected readonly modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  protected readonly icons = { mdiClose, mdiFolderOpenOutline, mdiImagePlus, mdiPencil };
  protected readonly desktop = desktop;
  protected readonly source = signal('');
  protected readonly available = signal('');
  protected readonly error = signal('');
  protected readonly opened = signal(false);
  protected choices: string[] = [];
  protected open() {
    this.choices = linkedImages(this.document());
    this.select(this.document().icon ?? '');
    this.opened.set(true);
    this.modal().nativeElement.showModal();
  }
  protected select(path: string) {
    const value = path.trim();
    if (value !== this.source() || !this.opened()) {
      this.error.set('');
      this.available.set('');
      this.source.set(value);
    }
  }
  protected async browse() {
    try {
      const [path] = await pickFiles('image', false);
      if (path) this.select(path);
    } catch (error) {
      this.error.set(String(error));
    }
  }
  protected apply(value: string | null) {
    if (value !== null && (!value || this.available() !== value)) return;
    if (this.document().icon !== value) {
      this.document().icon = value;
      this.changed.emit();
    }
    this.modal().nativeElement.close();
  }
}
