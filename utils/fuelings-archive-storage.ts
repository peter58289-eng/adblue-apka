import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import {
  FUELINGS_ARCHIVE_KEY,
  FuelingsArchiveEntry,
  FuelingsArchiveStorage,
} from '../types/fuelings-archive';

function emptyStorage(): FuelingsArchiveStorage {
  return { version: 1, entries: [] };
}

async function archiveDir(): Promise<string | null> {
  const base = FileSystem.documentDirectory;
  if (!base) return null;
  const dir = `${base}fuelings-archive/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  return dir;
}

export async function loadFuelingsArchive(): Promise<FuelingsArchiveStorage> {
  try {
    const raw = await AsyncStorage.getItem(FUELINGS_ARCHIVE_KEY);
    if (!raw) return emptyStorage();
    const parsed = JSON.parse(raw) as FuelingsArchiveStorage;
    if (!parsed || !Array.isArray(parsed.entries)) return emptyStorage();
    return { version: 1, entries: parsed.entries };
  } catch {
    return emptyStorage();
  }
}

async function persist(storage: FuelingsArchiveStorage): Promise<void> {
  await AsyncStorage.setItem(FUELINGS_ARCHIVE_KEY, JSON.stringify(storage));
}

export async function saveFuelingsPdfToArchive(params: {
  sourceUri: string;
  title: string;
  scope: string;
  periodLabel: string;
}): Promise<FuelingsArchiveEntry> {
  const dir = await archiveDir();
  if (!dir) {
    throw new Error('Brak katalogu na archiwum PDF.');
  }

  const id = `fa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dest = `${dir}${id}.pdf`;
  await FileSystem.copyAsync({ from: params.sourceUri, to: dest });

  const entry: FuelingsArchiveEntry = {
    id,
    title: params.title,
    scope: params.scope,
    periodLabel: params.periodLabel,
    fileUri: dest,
    createdAt: new Date().toISOString(),
  };

  const storage = await loadFuelingsArchive();
  storage.entries = [entry, ...storage.entries];
  await persist(storage);
  return entry;
}

export async function removeFuelingsArchiveEntry(id: string): Promise<void> {
  const storage = await loadFuelingsArchive();
  const target = storage.entries.find((e) => e.id === id);
  storage.entries = storage.entries.filter((e) => e.id !== id);
  await persist(storage);
  if (target?.fileUri) {
    try {
      await FileSystem.deleteAsync(target.fileUri, { idempotent: true });
    } catch {
      // ignore
    }
  }
}

export async function shareFuelingsArchivePdf(entry: FuelingsArchiveEntry): Promise<void> {
  const uri = entry.fileUri.startsWith('file://') ? entry.fileUri : `file://${entry.fileUri}`;
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: entry.title,
      UTI: 'com.adobe.pdf',
    });
    return;
  }
  if (Platform.OS === 'ios') {
    await Share.share({ url: uri, title: entry.title });
    return;
  }
  await Share.share({ message: entry.title, url: uri, title: entry.title });
}
