import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { useImportantNotes } from '../hooks/use-important-notes';
import { useSpeechDictation } from '../hooks/use-speech-dictation';
import { createImportantNotesStyles } from '../styles/important-notes-styles';
import {
  attachmentKindLabel,
  ImportantAttachment,
  ImportantNote,
} from '../types/important-note';
import { formatDatePL, formatTimePL } from '../types/tour';
import { ensureFileUri } from '../utils/important-note-media';
import { PhotoViewerModal } from './PhotoViewerModal';

function attachmentIcon(kind: ImportantAttachment['kind']): string {
  switch (kind) {
    case 'photo':
      return '📷';
    case 'video':
      return '🎬';
    case 'pdf':
      return '📄';
  }
}

function attachmentDisplayName(attachment: ImportantAttachment): string {
  if (attachment.name?.trim()) return attachment.name.trim();
  const parts = attachment.uri.split('/');
  return parts[parts.length - 1] || attachmentKindLabel(attachment.kind);
}

type NoteCardProps = {
  note: ImportantNote;
  expanded: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onSave: (title: string, body: string) => Promise<void>;
  onAddPhoto: () => Promise<void>;
  onAddVideo: () => Promise<void>;
  onAddPdf: () => Promise<void>;
  onRemoveAttachment: (attachmentId: string) => void;
  onOpenAttachment: (attachment: ImportantAttachment) => void;
};

function ImportantNoteCard({
  note,
  expanded,
  onToggle,
  onRemove,
  onSave,
  onAddPhoto,
  onAddVideo,
  onAddPdf,
  onRemoveAttachment,
  onOpenAttachment,
}: NoteCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createImportantNotesStyles(colors), [colors]);
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [saving, setSaving] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  useEffect(() => {
    setTitle(note.title);
    setBody(note.body);
  }, [note.id, note.title, note.body]);

  const appendDictation = (text: string) => {
    setBody((prev) => {
      const base = prev.trim();
      return base ? `${base} ${text}` : text;
    });
  };

  const { listening, start, stop } = useSpeechDictation(appendDictation);
  const dirty = title.trim() !== note.title.trim() || body !== note.body;
  const photos = note.attachments.filter((a) => a.kind === 'photo');
  const files = note.attachments.filter((a) => a.kind !== 'photo');

  const confirmRemove = () => {
    Alert.alert('Usunąć notatkę?', `"${note.title}" zostanie trwale usunięta wraz z załącznikami.`, [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: onRemove },
    ]);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(title, body);
    } finally {
      setSaving(false);
    }
  };

  const openPhoto = (attachmentId: string) => {
    const index = photos.findIndex((p) => p.id === attachmentId);
    if (index >= 0) {
      setViewerIndex(index);
      setViewerVisible(true);
    }
  };

  return (
    <View style={[styles.card, expanded && styles.cardExpanded]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardHeaderMain}>
          <Text style={styles.cardTitle} numberOfLines={expanded ? 2 : 1}>
            {note.title.trim() || 'Bez tytułu'}
          </Text>
          <Text style={styles.cardMeta}>
            {formatDatePL(note.updatedAt)} · {formatTimePL(note.updatedAt)}
          </Text>
          {!expanded && note.body.trim() ? (
            <Text style={styles.cardSummary} numberOfLines={2}>
              {note.body.trim()}
            </Text>
          ) : null}
          {!expanded && note.attachments.length > 0 ? (
            <Text style={styles.cardMeta}>
              {note.attachments.length}{' '}
              {note.attachments.length === 1 ? 'załącznik' : 'załączników'}
            </Text>
          ) : null}
        </View>
        <View style={styles.headerActions}>
          {expanded ? (
            <TouchableOpacity onPress={confirmRemove} hitSlop={8} style={styles.actionBtn}>
              <Text style={styles.removeText}>Usuń</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={onToggle} hitSlop={8} style={styles.actionBtn}>
            <Text style={styles.toggleText}>{expanded ? 'Zwiń' : 'Rozwiń'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {expanded ? (
        <View style={styles.cardBody}>
          <TextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            placeholder="Nazwa notatki"
            placeholderTextColor={colors.placeholder}
          />
          <TextInput
            style={styles.bodyInput}
            multiline
            value={body}
            onChangeText={setBody}
            placeholder="Ważne informacje…"
            placeholderTextColor={colors.placeholder}
            textAlignVertical="top"
          />

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={[styles.dictateBtn, listening && styles.dictateBtnActive]}
              onPress={() => (listening ? stop() : void start())}>
              <Text style={styles.dictateBtnText}>{listening ? '■ Zatrzymaj' : '🎤 Dyktuj'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, (!dirty || saving) && { opacity: 0.5 }]}
              onPress={() => void handleSave()}
              disabled={!dirty || saving}>
              <Text style={styles.saveBtnText}>{saving ? '…' : 'Zapisz'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.attachBtn} onPress={() => void onAddPhoto()}>
              <Text style={styles.attachBtnText}>📷 Zdjęcie</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.attachBtn} onPress={() => void onAddVideo()}>
              <Text style={styles.attachBtnText}>🎬 Wideo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.attachBtn} onPress={() => void onAddPdf()}>
              <Text style={styles.attachBtnText}>📄 PDF</Text>
            </TouchableOpacity>
          </View>

          {photos.length > 0 ? (
            <>
              <Text style={styles.attachmentsTitle}>Zdjęcia ({photos.length})</Text>
              <View style={styles.photoStrip}>
                {photos.map((photo) => (
                  <View key={photo.id} style={styles.photoTile}>
                    <TouchableOpacity onPress={() => openPhoto(photo.id)} activeOpacity={0.85}>
                      <Image
                        source={{ uri: ensureFileUri(photo.uri) }}
                        style={styles.photoImage}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ position: 'absolute', top: -4, right: -4 }}
                      onPress={() => onRemoveAttachment(photo.id)}
                      hitSlop={6}>
                      <Text style={styles.attachmentRemove}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {files.length > 0 ? (
            <>
              <Text style={styles.attachmentsTitle}>Pliki ({files.length})</Text>
              {files.map((file) => (
                <View key={file.id} style={styles.attachmentRow}>
                  <Text style={styles.attachmentIcon}>{attachmentIcon(file.kind)}</Text>
                  <View style={styles.attachmentInfo}>
                    <Text style={styles.attachmentName} numberOfLines={1}>
                      {attachmentDisplayName(file)}
                    </Text>
                    <Text style={styles.attachmentKind}>{attachmentKindLabel(file.kind)}</Text>
                  </View>
                  <TouchableOpacity onPress={() => onOpenAttachment(file)} hitSlop={8}>
                    <Text style={styles.attachmentOpen}>Otwórz</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onRemoveAttachment(file.id)} hitSlop={8}>
                    <Text style={styles.attachmentRemove}>✕</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : null}

      <PhotoViewerModal
        photos={photos.map((p) => ({ id: p.id, uri: p.uri, createdAt: p.createdAt }))}
        index={viewerIndex}
        visible={viewerVisible}
        onClose={() => setViewerVisible(false)}
      />
    </View>
  );
}

export function ImportantNotesPanel() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createImportantNotesStyles(colors), [colors]);
  const notesApi = useImportantNotes();
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const [busyNoteId, setBusyNoteId] = useState<string | null>(null);

  const handleCreate = async () => {
    const id = await notesApi.createNote();
    setExpandedNoteId(id);
  };

  const pickPhoto = async (noteId: string, fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Brak uprawnień', fromCamera ? 'Zezwól na aparat.' : 'Zezwól na galerię.');
      return;
    }

    setBusyNoteId(noteId);
    try {
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.8, allowsEditing: false })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.8,
            allowsEditing: false,
          });
      if (result.canceled || !result.assets[0]) return;
      await notesApi.addAttachment(noteId, result.assets[0].uri, 'photo');
    } catch {
      Alert.alert('Błąd', 'Nie udało się dodać zdjęcia.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const addPhoto = async (noteId: string) => {
    Alert.alert('Dodaj zdjęcie', 'Wybierz źródło', [
      { text: 'Aparat', onPress: () => void pickPhoto(noteId, true) },
      { text: 'Galeria', onPress: () => void pickPhoto(noteId, false) },
      { text: 'Anuluj', style: 'cancel' },
    ]);
  };

  const addVideo = async (noteId: string) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Brak uprawnień', 'Zezwól na galerię.');
      return;
    }

    setBusyNoteId(noteId);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 1,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      await notesApi.addAttachment(noteId, asset.uri, 'video', asset.fileName ?? undefined);
    } catch {
      Alert.alert('Błąd', 'Nie udało się dodać wideo.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const addPdf = async (noteId: string) => {
    setBusyNoteId(noteId);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await notesApi.addAttachment(noteId, asset.uri, 'pdf', asset.name);
    } catch {
      Alert.alert('Błąd', 'Nie udało się dodać PDF.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const openAttachment = async (attachment: ImportantAttachment) => {
    try {
      const uri = ensureFileUri(attachment.uri);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri);
        return;
      }
      Alert.alert('Podgląd niedostępny', 'Nie można otworzyć pliku na tym urządzeniu.');
    } catch {
      Alert.alert('Błąd', 'Nie udało się otworzyć pliku.');
    }
  };

  if (notesApi.isLoading) {
    return <Text style={styles.loadingLabel}>Ładowanie notatek…</Text>;
  }

  return (
    <View style={styles.panel}>
      <TouchableOpacity style={styles.addBtn} onPress={() => void handleCreate()}>
        <Text style={styles.addBtnText}>+ Nowa notatka</Text>
      </TouchableOpacity>

      {notesApi.notes.length === 0 ? (
        <View style={styles.emptyBlock}>
          <Text style={styles.emptyTitle}>Brak notatek</Text>
          <Text style={styles.emptyText}>
            Zapisuj ważne informacje z klawiatury lub głosowo. Dołącz zdjęcia, wideo i pliki PDF.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {busyNoteId ? (
            <ActivityIndicator color={colors.accent} style={{ marginBottom: 8 }} />
          ) : null}
          {notesApi.notes.map((note) => (
            <ImportantNoteCard
              key={note.id}
              note={note}
              expanded={expandedNoteId === note.id}
              onToggle={() =>
                setExpandedNoteId((current) => (current === note.id ? null : note.id))
              }
              onRemove={() => {
                void notesApi.removeNote(note.id);
                if (expandedNoteId === note.id) setExpandedNoteId(null);
              }}
              onSave={(title, body) => notesApi.updateNote(note.id, { title, body })}
              onAddPhoto={() => addPhoto(note.id)}
              onAddVideo={() => addVideo(note.id)}
              onAddPdf={() => addPdf(note.id)}
              onRemoveAttachment={(attachmentId) => {
                void notesApi.removeAttachment(note.id, attachmentId);
              }}
              onOpenAttachment={(attachment) => void openAttachment(attachment)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
