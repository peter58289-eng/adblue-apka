import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import {
  WORK_TIME_ARCHIVE_KEY,
  WORK_TIME_PDF_REMINDER_KEY,
  WorkTimeArchiveEntry,
  WorkTimeArchiveStorage,
} from '../types/work-time-archive';
import { addDaysIso, startOfIsoWeek, todayIsoDate } from './work-days-storage';

function emptyStorage(): WorkTimeArchiveStorage {
  return { version: 1, entries: [] };
}

async function archiveDir(): Promise<string | null> {
  const base = FileSystem.documentDirectory;
  if (!base) return null;
  const dir = `${base}work-time-archive/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  return dir;
}

export async function loadWorkTimeArchive(): Promise<WorkTimeArchiveStorage> {
  try {
    const raw = await AsyncStorage.getItem(WORK_TIME_ARCHIVE_KEY);
    if (!raw) return emptyStorage();
    const parsed = JSON.parse(raw) as WorkTimeArchiveStorage;
    if (!parsed || !Array.isArray(parsed.entries)) return emptyStorage();
    return { version: 1, entries: parsed.entries };
  } catch {
    return emptyStorage();
  }
}

async function persist(storage: WorkTimeArchiveStorage): Promise<void> {
  await AsyncStorage.setItem(WORK_TIME_ARCHIVE_KEY, JSON.stringify(storage));
}

export async function saveWorkTimePdfToArchive(params: {
  sourceUri: string;
  title: string;
  scope: string;
  periodLabel: string;
}): Promise<WorkTimeArchiveEntry> {
  const dir = await archiveDir();
  if (!dir) {
    throw new Error('Brak katalogu na archiwum PDF.');
  }

  const id = `wta-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dest = `${dir}${id}.pdf`;
  await FileSystem.copyAsync({ from: params.sourceUri, to: dest });

  const entry: WorkTimeArchiveEntry = {
    id,
    title: params.title,
    scope: params.scope,
    periodLabel: params.periodLabel,
    fileUri: dest,
    createdAt: new Date().toISOString(),
  };

  const storage = await loadWorkTimeArchive();
  storage.entries = [entry, ...storage.entries];
  await persist(storage);
  return entry;
}

export async function removeWorkTimeArchiveEntry(id: string): Promise<void> {
  const storage = await loadWorkTimeArchive();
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

export async function shareWorkTimeArchivePdf(entry: WorkTimeArchiveEntry): Promise<void> {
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

/** Poniedziałek bieżącego tygodnia (ISO). */
export function currentMondayIso(ref = todayIsoDate()): string {
  return startOfIsoWeek(ref);
}

/** Poprzedni tydzień roboczy (pon–niedz przed bieżącym). */
export function previousWeekRange(ref = todayIsoDate()): { from: string; to: string } {
  const thisMonday = startOfIsoWeek(ref);
  const from = addDaysIso(thisMonday, -7);
  const to = addDaysIso(thisMonday, -1);
  return { from, to };
}

export function isMonday(isoDate = todayIsoDate()): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 1;
}

export async function getWorkTimePdfReminderAck(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(WORK_TIME_PDF_REMINDER_KEY);
  } catch {
    return null;
  }
}

export async function ackWorkTimePdfReminder(mondayIso: string): Promise<void> {
  await AsyncStorage.setItem(WORK_TIME_PDF_REMINDER_KEY, mondayIso);
}

export async function shouldShowMondayWorkPdfReminder(): Promise<boolean> {
  if (!isMonday()) return false;
  const monday = currentMondayIso();
  const ack = await getWorkTimePdfReminderAck();
  return ack !== monday;
}
