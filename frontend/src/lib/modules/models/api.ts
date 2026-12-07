// Typed wrappers over backend/crates/blue-codex-app/src/commands/models.rs.
import { open } from '@tauri-apps/plugin-dialog';
import { invoke, listen, type UnlistenFn } from '$lib/shared/api';

export type Role = 'builder' | 'translator';
export type LocationKind = 'file' | 'endpoint' | 'missing';

export interface ModelStatus {
  id: string;
  name: string;
  roles: Role[];
  location: LocationKind;
  /** File path or server URL; null when missing. */
  detail: string | null;
  loaded: boolean;
  is_translator: boolean;
}

export interface DownloadProgress {
  id: string;
  done: number;
  total: number | null;
}

export const listModels = () => invoke<ModelStatus[]>('list_models');
export const setModelFile = (id: string, path: string) => invoke<void>('set_model_file', { id, path });
export const setModelEndpoint = (id: string, url: string | null) =>
  invoke<void>('set_model_endpoint', { id, url });
export const downloadModel = (id: string) => invoke<void>('download_model', { id });
export const loadModel = (id: string) => invoke<void>('load_model', { id });
export const unloadModel = () => invoke<void>('unload_model');
export const setTranslator = (id: string) => invoke<void>('set_translator', { id });

export const onDownloadProgress = (cb: (p: DownloadProgress) => void): Promise<UnlistenFn> =>
  listen<DownloadProgress>('model-download', (e) => cb(e.payload));

/** Asks for a GGUF file; null when the dialog is cancelled. */
export async function pickGguf(): Promise<string | null> {
  const picked = await open({
    multiple: false,
    directory: false,
    filters: [{ name: 'GGUF model', extensions: ['gguf'] }],
  });
  return typeof picked === 'string' ? picked : null;
}
