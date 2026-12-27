import { invoke, isTauri } from '@tauri-apps/api/core';
import { openUrl as openExternal } from '@tauri-apps/plugin-opener';
import type { Document, FieldKind, HistoryEntry } from './model';

export const desktop = isTauri();

interface Repository {
  list(): Promise<Document[]>;
  save(doc: Document): Promise<Document>;
  delete(doc: Document): Promise<void>;
  history(id: string): Promise<HistoryEntry[]>;
  paths(): Promise<[string, string]>;
}

export const repository: Repository = desktop
  ? {
      list: () => invoke('list'),
      save: (doc) => invoke('save', { doc }),
      delete: (doc) => invoke('delete', { id: doc.id, rev: doc.rev }),
      history: (id) => invoke('history', { id }),
      paths: () => invoke('paths'),
    }
  : {
      list: async () => (await import('./preview')).preview.list(),
      save: async (doc) => (await import('./preview')).preview.save(doc),
      delete: async (doc) => (await import('./preview')).preview.delete(doc),
      history: async (id) => (await import('./preview')).preview.history(id),
      paths: () =>
        Promise.resolve(['Aperçu dans ce navigateur', 'Disponible dans l’application Windows']),
    };

export async function pickFiles(kind: FieldKind, multiple: boolean): Promise<string[]> {
  if (!desktop) throw new Error('Dans l’aperçu web, collez le chemin du fichier.');
  return invoke('pick_files', { kind, multiple });
}

export async function openUrl(url: string): Promise<void> {
  const parsed = new URL(url);
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password)
    throw new Error('Lien non autorisé.');
  if (desktop) await openExternal(parsed.href);
  else window.open(parsed.href, '_blank', 'noopener,noreferrer');
}

export async function guardWindow(canClose: () => boolean) {
  if (!desktop) {
    window.addEventListener('beforeunload', (event) => {
      if (!canClose()) event.preventDefault();
    });
    return;
  }
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const current = getCurrentWindow();
  const { listen } = await import('@tauri-apps/api/event');
  await listen('plan-flow-quit', async () => {
    if (canClose()) await current.destroy();
  });
}
