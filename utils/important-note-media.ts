import * as FileSystem from 'expo-file-system/legacy';

import { ImportantAttachment, ImportantAttachmentKind } from '../types/important-note';
import { newId } from '../types/tour';

const MEDIA_ROOT = 'important-notes';

function mediaDir(noteId: string): string | null {
  const root = FileSystem.documentDirectory;
  if (!root) return null;
  return `${root}${MEDIA_ROOT}/${noteId}/`;
}

function guessExtension(sourceUri: string, kind: ImportantAttachmentKind, name?: string): string {
  const fromName = name?.match(/\.([a-zA-Z0-9]+)$/i)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  const fromUri = sourceUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/i)?.[1]?.toLowerCase();
  if (fromUri) return fromUri;
  if (kind === 'pdf') return 'pdf';
  if (kind === 'video') return 'mp4';
  return 'jpg';
}

export async function persistImportantAttachment(
  sourceUri: string,
  noteId: string,
  kind: ImportantAttachmentKind,
  name?: string,
): Promise<ImportantAttachment> {
  const dir = mediaDir(noteId);
  if (!dir) {
    throw new Error('Brak katalogu na pliki.');
  }

  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const ext = guessExtension(sourceUri, kind, name);
  const dest = `${dir}${kind}-${newId()}.${ext}`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });

  return {
    id: newId(),
    kind,
    uri: dest,
    name: name?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteImportantAttachment(uri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // ignore missing files
  }
}

export async function deleteImportantNoteMedia(noteId: string): Promise<void> {
  const dir = mediaDir(noteId);
  if (!dir) return;
  try {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  } catch {
    // ignore
  }
}

export function ensureFileUri(uri: string): string {
  if (
    uri.startsWith('file://') ||
    uri.startsWith('http://') ||
    uri.startsWith('https://') ||
    uri.startsWith('content://')
  ) {
    return uri;
  }
  return `file://${uri}`;
}
