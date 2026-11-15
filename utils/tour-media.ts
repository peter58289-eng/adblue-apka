import * as FileSystem from 'expo-file-system/legacy';

import { newId, TourAttachment } from '../types/tour';

const MEDIA_ROOT = 'tour-media';

function mediaDir(tourId: string): string | null {
  const root = FileSystem.documentDirectory;
  if (!root) return null;
  return `${root}${MEDIA_ROOT}/${tourId}/`;
}

export async function persistTourPhoto(
  sourceUri: string,
  tourId: string,
  prefix: 'loading' | 'unloading' | 'workday',
  kind: 'image' | 'video' | 'pdf' = 'image',
  name?: string,
): Promise<TourAttachment> {
  const dir = mediaDir(tourId);
  if (!dir) {
    throw new Error('Brak katalogu na zdjęcia.');
  }

  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const extMatch = sourceUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const rawExt = extMatch?.[1]?.toLowerCase() ?? (kind === 'video' ? 'mp4' : kind === 'pdf' ? 'pdf' : 'jpg');
  const ext =
    kind === 'video'
      ? rawExt === 'mov' || rawExt === 'mp4' || rawExt === 'm4v'
        ? rawExt
        : 'mp4'
      : kind === 'pdf'
        ? 'pdf'
        : rawExt === 'png'
          ? 'png'
          : 'jpg';
  const dest = `${dir}${prefix}-${newId()}.${ext}`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });

  return {
    id: newId(),
    uri: dest,
    createdAt: new Date().toISOString(),
    kind,
    name: name?.trim() || undefined,
  };
}

export async function deleteTourPhoto(uri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // ignore missing files
  }
}

export async function deleteTourPhotos(photos: TourAttachment[] | undefined): Promise<void> {
  if (!photos?.length) return;
  await Promise.all(photos.map((p) => deleteTourPhoto(p.uri)));
}

export function normalizeAttachments(photos: TourAttachment[] | undefined): TourAttachment[] {
  return (photos ?? []).filter((p) => Boolean(p.id && p.uri));
}

export function ensureImageUri(uri: string): string {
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
