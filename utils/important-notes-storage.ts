import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  IMPORTANT_NOTES_STORAGE_KEY,
  ImportantNote,
  ImportantNotesStorage,
} from '../types/important-note';

const EMPTY: ImportantNotesStorage = { version: 1, notes: [] };

export async function loadImportantNotes(): Promise<ImportantNotesStorage> {
  try {
    const raw = await AsyncStorage.getItem(IMPORTANT_NOTES_STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as ImportantNotesStorage;
    if (parsed?.version !== 1 || !Array.isArray(parsed.notes)) return EMPTY;
    return parsed;
  } catch {
    return EMPTY;
  }
}

export async function saveImportantNotes(data: ImportantNotesStorage): Promise<void> {
  const json = JSON.stringify(data);
  if (json == null) {
    throw new Error('Nie udało się zapisać notatek.');
  }
  await AsyncStorage.setItem(IMPORTANT_NOTES_STORAGE_KEY, json);
}

export function sortImportantNotes(notes: ImportantNote[]): ImportantNote[] {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
