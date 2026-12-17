import { invoke, isTauri } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import type { NoteNode, Source } from './model';

export const desktop = isTauri();
export const platform = () => invoke<string>('platform');
export const hierarchy = () => invoke<NoteNode[]>('list_notebooks');
export const resolvePageGuid = (id: string) => invoke<string>('resolve_page_guid', { id });
export const convert = (source: Source, output: string) => invoke<string>('convert_item', { source, output });
export const reveal = (path: string) => invoke<void>('open_folder', { path });
 
export async function pickFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true, directory: false,
    filters: [{ name: 'OneNote files', extensions: ['one', 'onetoc2', 'onepkg'] }],
  });
  return selected ? (Array.isArray(selected) ? selected : [selected]) : [];
}

export async function pickFolder(): Promise<string | null> {
  const selected = await open({ directory: true, multiple: false });
  return typeof selected === 'string' ? selected : null;
}

export function watchDrop(
  onPaths: (paths: string[]) => void,
  onHover: (active: boolean) => void
) {
  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    onHover(payload.type === 'enter' || payload.type === 'over');

    if (payload.type === 'drop') {
      onPaths(payload.paths);
    }
  });
}