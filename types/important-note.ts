import { newId } from './tour';

export type ImportantAttachmentKind = 'photo' | 'video' | 'pdf';

export type ImportantAttachment = {
  id: string;
  kind: ImportantAttachmentKind;
  uri: string;
  name?: string;
  createdAt: string;
};

export type ImportantNote = {
  id: string;
  title: string;
  body: string;
  attachments: ImportantAttachment[];
  createdAt: string;
  updatedAt: string;
};

export type ImportantNotesStorage = {
  version: 1;
  notes: ImportantNote[];
};

export const IMPORTANT_NOTES_STORAGE_KEY = 'adblue-important-notes-v1';

export function createImportantNote(title = 'Nowa notatka'): ImportantNote {
  const now = new Date().toISOString();
  return {
    id: newId(),
    title,
    body: '',
    attachments: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function attachmentKindLabel(kind: ImportantAttachmentKind): string {
  switch (kind) {
    case 'photo':
      return 'Zdjęcie';
    case 'video':
      return 'Wideo';
    case 'pdf':
      return 'PDF';
  }
}
