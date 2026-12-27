import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { desktop } from './ipc';
import { webUrl } from './editor/editor-state';

export type MediaKind = 'image' | 'video';

/** Local URLs are scoped to this app session and need no object URL cleanup. */
export async function mediaUrl(value: string, kind: MediaKind): Promise<string> {
  const path = value.trim();
  if (webUrl(path)) return new URL(path).href;
  if (!/^[a-z]:[\\/]/i.test(path))
    throw new Error('Indiquez un chemin local complet ou un lien HTTP(S).');
  if (!desktop)
    throw new Error('Ouvrez Plan Flow sur Windows pour prévisualiser ce fichier local.');
  const id = await invoke<string>('preview_media', { path, kind });
  return convertFileSrc(id, 'planmedia');
}
