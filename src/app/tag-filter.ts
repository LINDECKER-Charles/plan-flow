import { Component, computed, input, model } from '@angular/core';
import { mdiTagOutline } from '@mdi/js';
import { Icon } from './icon';
import type { Document } from './model';

export function tagNames(docs: readonly Document[]) {
  const names = new Map<string, string>();
  for (const doc of docs) {
    for (const tag of doc.tags) {
      const key = tag.toLowerCase();
      if (!names.has(key)) names.set(key, tag);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
}

export function matchesTag(doc: Document, tag: string) {
  return !tag || doc.tags.some((value) => value.toLowerCase() === tag.toLowerCase());
}

@Component({
  selector: 'app-tag-filter',
  imports: [Icon],
  template: ` @if (options().length || tag()) {
    <label [class.active]="tag()">
      <app-icon [path]="icon" />
      <select #filter aria-label="Filtrer par tag" (change)="tag.set(filter.value)">
        <option value="" [selected]="!tag()">Tous les tags</option>
        @for (name of options(); track name) {
          <option [selected]="name.toLowerCase() === tag().toLowerCase()" [value]="name">
            {{ name }}
          </option>
        }
      </select>
    </label>
  }`,
  styles: `
    :host {
      display: contents;
    }
    label {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 0 10px;
      border-radius: 4px;
      max-width: 100%;
      color: var(--nsd-text-moderate);
      background: var(--nsd-surface-mid);
      border: 1px solid var(--nsd-stroke-weak);
    }
    .active {
      color: var(--nsd-primary);
      border-color: currentColor;
    }
    select {
      background: var(--nsd-surface-mid);
      color: inherit;
      font: 500 14px/20px var(--nsd-font);
      height: 34px;
      border: 0;
      max-width: 180px;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    option {
      color: var(--nsd-text-strong);
    }
  `,
})
export class TagFilter {
  readonly documents = input.required<readonly Document[]>();
  readonly tag = model('');
  protected readonly icon = mdiTagOutline;
  protected readonly options = computed(() => {
    const names = tagNames(this.documents());
    const tag = this.tag();
    if (tag && !names.some((name) => name.toLowerCase() === tag.toLowerCase())) names.push(tag);
    return names;
  });
}
