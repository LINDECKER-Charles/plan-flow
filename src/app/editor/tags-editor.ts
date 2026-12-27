import {
  Component,
  ElementRef,
  OnChanges,
  SimpleChanges,
  input,
  output,
  viewChild,
} from '@angular/core';
import { mdiClose, mdiTagOutline } from '@mdi/js';
import { Icon } from '../icon';
import type { Document } from '../model';
import { addTags, tagLimit, tagSuggestions } from './editor-state';

@Component({
  selector: 'app-tags-editor',
  imports: [Icon],
  template: `
    @let tags = document().tags;
    <div class="tag-input">
      <label for="tag-entry"><app-icon [path]="tagIcon" /> Tags</label>
      @for (tag of tags; track tag; let i = $index) {
        <button
          class="nsd-button nsd-button--sm chip"
          [attr.aria-label]="'Retirer le tag ' + tag"
          (click)="remove(i)"
        >
          <span>{{ tag }}</span><app-icon [path]="closeIcon" />
        </button>
      }
      @let items = suggestions;
      <input
        id="tag-entry"
        #entry
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        [attr.aria-expanded]="!!items.length"
        [attr.aria-controls]="items.length ? 'tag-options' : null"
        [attr.aria-activedescendant]="items[selected] ? 'tag-option-' + selected : null"
        [attr.aria-invalid]="!!error"
        [attr.aria-describedby]="error ? 'tag-error' : null"
        [value]="query"
        [placeholder]="tags.length ? 'Ajouter un tag…' : 'Saisir un tag puis Entrée ou une virgule'"
        (focus)="expanded = true"
        (click)="expanded = true"
        (blur)="blur()"
        (input)="type(entry.value)"
        (keydown)="key($event)"
      />
      <span class="nsd-body-sm nsd-tabular nsd-subdued count">{{ tags.length }} / {{ limit }}</span>
      @if (items.length) {
        <div class="suggestions" id="tag-options" role="listbox" aria-label="Tags existants">
          @for (item of items; track item; let i = $index) {
            <button
              role="option"
              [id]="'tag-option-' + i"
              tabindex="-1"
              [attr.aria-selected]="selected === i"
              (pointerdown)="$event.preventDefault()"
              (click)="choose(item)"
            >
              <app-icon [path]="tagIcon" /> {{ item }}
            </button>
          }
        </div>
      }
    </div>
    @if (error) {
      <p id="tag-error" class="nsd-field-error" role="alert">{{ error }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .tag-input {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      position: relative;
      gap: 5px;
      padding: 4px 10px;
      border: 1px solid var(--nsd-stroke-subdued);
      background: var(--nsd-field);
      border-radius: var(--nsd-radius-sm);
    }
    .tag-input:focus-within {
      border-color: var(--nsd-stroke-strong);
    }
    label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--nsd-text-moderate);
      padding-right: 6px;
      cursor: text;
    }
    .chip {
      background: var(--nsd-surface-high);
      padding: 3px 6px 3px 9px;
      height: auto;
      min-height: 24px;
      max-width: 100%;
      font-size: 13px;
      color: var(--nsd-text-strong);
    }
    .chip span {
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .chip app-icon {
      color: var(--nsd-text-subdued);
    }
    input {
      flex: 1 1 170px;
      min-width: 0;
      height: 26px;
      background: transparent;
      color: var(--nsd-text-strong);
      font: inherit;
      border: none;
      padding: 2px 4px;
    }
    input::placeholder {
      color: var(--nsd-text-subdued);
    }
    input:focus-visible {
      outline: none;
    }
    .count {
      margin-left: auto;
    }
    .suggestions {
      position: absolute;
      inset: calc(100% + 6px) auto auto 0;
      z-index: 4;
      display: grid;
      min-width: min(220px, 100%);
      max-width: min(440px, 100%);
      padding: 6px 0;
      background: var(--nsd-surface-mid);
      border-radius: var(--nsd-radius-sm);
      border: 1px solid var(--nsd-stroke-weak);
      box-shadow: var(--nsd-shadow-lg);
    }
    .suggestions button {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 8px 12px;
      background: transparent;
      border: none;
      color: var(--nsd-text-moderate);
      text-align: left;
      font: inherit;
      cursor: pointer;
      overflow-wrap: anywhere;
    }
    .suggestions button:hover,
    .suggestions button[aria-selected='true'] {
      background: var(--nsd-surface-translucent-mid);
      color: var(--nsd-text-strong);
    }
  `,
})
export class TagsEditor implements OnChanges {
  readonly document = input.required<Document>();
  readonly options = input<string[]>([]);
  readonly changed = output<void>();
  readonly entry = viewChild.required<ElementRef<HTMLInputElement>>('entry');
  readonly closeIcon = mdiClose;
  readonly tagIcon = mdiTagOutline;
  readonly limit = tagLimit;
  query = '';
  selected = -1;
  expanded = false;
  error = '';

  ngOnChanges(changes: SimpleChanges) {
    if (changes['document']) {
      this.query = this.error = '';
      this.expanded = false;
      this.selected = -1;
    }
  }

  get suggestions(): string[] {
    const tags = this.document().tags;
    return this.expanded && tags.length < this.limit
      ? tagSuggestions(this.options(), tags, this.query)
      : [];
  }

  focus() {
    this.entry().nativeElement.focus();
  }

  type(value: string) {
    this.query = value;
    this.error = '';
    this.expanded = true;
    this.selected = -1;
    this.changed.emit();
    if (value.includes(',')) this.commit();
  }

  choose(tag: string) {
    this.query = tag;
    this.commit();
    this.focus();
  }

  key(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      const choice = this.suggestions[this.selected];
      if (choice) this.choose(choice);
      else this.commit();
    } else if (event.key === 'Escape') {
      this.expanded = false;
      this.selected = -1;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      this.expanded = true;
      const count = this.suggestions.length;
      if (!count) return;
      event.preventDefault();
      this.selected =
        event.key === 'ArrowDown'
          ? (this.selected + 1) % count
          : this.selected <= 0
            ? count - 1
            : this.selected - 1;
    }
  }

  blur() {
    this.expanded = false;
    this.commit();
  }

  commit(): boolean {
    const doc = this.document();
    const result = addTags(doc.tags, this.query);
    if (typeof result === 'string') {
      this.error = result;
      return false;
    }
    if (result.length !== doc.tags.length) {
      doc.tags = result;
      this.changed.emit();
    }
    this.query = this.error = this.entry().nativeElement.value = '';
    this.selected = -1;
    this.expanded = false;
    return true;
  }

  remove(index: number) {
    this.document().tags.splice(index, 1);
    this.error = '';
    this.changed.emit();
  }
}
