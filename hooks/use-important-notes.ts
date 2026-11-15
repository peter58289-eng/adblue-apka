import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  createImportantNote,
  ImportantAttachment,
  ImportantNote,
} from '../types/important-note';
import {
  deleteImportantAttachment,
  deleteImportantNoteMedia,
  persistImportantAttachment,
} from '../utils/important-note-media';
import { loadImportantNotes, saveImportantNotes, sortImportantNotes } from '../utils/important-notes-storage';

export function useImportantNotes() {
  const [notes, setNotes] = useState<ImportantNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const notesRef = useRef(notes);
  notesRef.current = notes;

  useEffect(() => {
    let active = true;
    void (async () => {
      const data = await loadImportantNotes();
      if (active) {
        setNotes(sortImportantNotes(data.notes));
        setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const persist = useCallback(async (updater: (prev: ImportantNote[]) => ImportantNote[]) => {
    const nextNotes = sortImportantNotes(updater(notesRef.current));
    notesRef.current = nextNotes;
    setNotes(nextNotes);
    await saveImportantNotes({ version: 1, notes: nextNotes });
    return nextNotes;
  }, []);

  const createNote = useCallback(async () => {
    const note = createImportantNote();
    await persist((prev) => [note, ...prev]);
    return note.id;
  }, [persist]);

  const updateNote = useCallback(
    async (id: string, updates: Pick<ImportantNote, 'title' | 'body'>) => {
      const now = new Date().toISOString();
      await persist((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                title: updates.title.trim() || 'Bez tytułu',
                body: updates.body,
                updatedAt: now,
              }
            : n,
        ),
      );
    },
    [persist],
  );

  const removeNote = useCallback(
    async (id: string) => {
      const target = notesRef.current.find((n) => n.id === id);
      if (target) {
        await Promise.all(target.attachments.map((a) => deleteImportantAttachment(a.uri)));
        await deleteImportantNoteMedia(id);
      }
      await persist((prev) => prev.filter((n) => n.id !== id));
    },
    [persist],
  );

  const addAttachment = useCallback(
    async (
      noteId: string,
      sourceUri: string,
      kind: ImportantAttachment['kind'],
      name?: string,
    ) => {
      const attachment = await persistImportantAttachment(sourceUri, noteId, kind, name);
      const now = new Date().toISOString();
      await persist((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? { ...n, attachments: [...n.attachments, attachment], updatedAt: now }
            : n,
        ),
      );
    },
    [persist],
  );

  const removeAttachment = useCallback(
    async (noteId: string, attachmentId: string) => {
      const note = notesRef.current.find((n) => n.id === noteId);
      const attachment = note?.attachments.find((a) => a.id === attachmentId);
      if (attachment) {
        await deleteImportantAttachment(attachment.uri);
      }
      const now = new Date().toISOString();
      await persist((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                attachments: n.attachments.filter((a) => a.id !== attachmentId),
                updatedAt: now,
              }
            : n,
        ),
      );
    },
    [persist],
  );

  const sortedNotes = useMemo(() => sortImportantNotes(notes), [notes]);

  return {
    notes: sortedNotes,
    isLoading,
    createNote,
    updateNote,
    removeNote,
    addAttachment,
    removeAttachment,
  };
}
