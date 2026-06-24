import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { useSpeechDictation } from '../hooks/use-speech-dictation';
import { TourAttachment } from '../types/tour';
import { deleteTourPhoto, ensureImageUri, persistTourPhoto } from '../utils/tour-media';
import { PhotoViewerModal } from './PhotoViewerModal';

const MAX_PHOTOS = 12;

type Props = {
  tourId: string;
  storagePrefix: 'loading' | 'unloading';
  note?: string;
  photos?: TourAttachment[];
  readOnly?: boolean;
  embedded?: boolean;
  onSave: (updates: { note?: string; photos?: TourAttachment[] }) => Promise<void>;
};

export function DocumentationSection({
  tourId,
  storagePrefix,
  note,
  photos = [],
  readOnly = false,
  embedded = false,
  onSave,
}: Props) {
  const [expanded, setExpanded] = useState(Boolean(note?.trim() || photos.length));
  const [noteText, setNoteText] = useState(note ?? '');
  const [saving, setSaving] = useState(false);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  useEffect(() => {
    setNoteText(note ?? '');
  }, [note]);

  const hasContent = Boolean(note?.trim() || photos.length);
  const noteDirty = noteText.trim() !== (note?.trim() ?? '');

  const appendDictation = (text: string) => {
    setNoteText((prev) => {
      const base = prev.trim();
      return base ? `${base} ${text}` : text;
    });
  };

  const { listening, start, stop } = useSpeechDictation(appendDictation);

  const handleSaveNote = async () => {
    const trimmed = noteText.trim();
    setSaving(true);
    try {
      await onSave({ note: trimmed || undefined, photos });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = () => {
    Alert.alert('Usuń notatkę', 'Czy na pewno usunąć notatkę?', [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          setNoteText('');
          void onSave({ note: undefined, photos });
        },
      },
    ]);
  };

  const pickPhoto = async (fromCamera: boolean) => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Limit', `Maksymalnie ${MAX_PHOTOS} zdjęć.`);
      return;
    }

    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Brak uprawnień', fromCamera ? 'Zezwól na aparat.' : 'Zezwól na galerię.');
      return;
    }

    setAddingPhoto(true);
    try {
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.8, allowsEditing: false })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.8,
            allowsEditing: false,
          });
      if (result.canceled || !result.assets[0]) return;

      const attachment = await persistTourPhoto(result.assets[0].uri, tourId, storagePrefix);
      await onSave({ note: note?.trim() || undefined, photos: [...photos, attachment] });
    } catch {
      Alert.alert('Błąd', 'Nie udało się dodać zdjęcia.');
    } finally {
      setAddingPhoto(false);
    }
  };

  const handleAddPhoto = () => {
    Alert.alert('Dodaj zdjęcie', 'Wybierz źródło', [
      { text: 'Aparat', onPress: () => void pickPhoto(true) },
      { text: 'Galeria', onPress: () => void pickPhoto(false) },
      { text: 'Anuluj', style: 'cancel' },
    ]);
  };

  const handleRemovePhoto = (photo: TourAttachment) => {
    Alert.alert('Usuń zdjęcie', 'Czy na pewno usunąć to zdjęcie?', [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await deleteTourPhoto(photo.uri);
            const next = photos.filter((p) => p.id !== photo.id);
            await onSave({ note: note?.trim() || undefined, photos: next });
          })();
        },
      },
    ]);
  };

  const contentBadge = [
    photos.length > 0 ? `${photos.length} zdj.` : '',
    note?.trim() ? 'notatka' : '',
  ]
    .filter(Boolean)
    .join(', ');

  const openViewer = (index: number) => {
    setViewerIndex(index);
    setViewerVisible(true);
  };

  return (
    <View style={[styles.wrap, embedded && styles.wrapEmbedded]}>
      <TouchableOpacity
        style={[styles.toggle, embedded && styles.toggleEmbedded]}
        onPress={() => setExpanded((v) => !v)}
        activeOpacity={0.7}>
        <Text style={[styles.toggleText, embedded && styles.toggleTextEmbedded]}>
          {expanded ? 'Zwiń' : 'Rozwiń'} · Notatki i zdjęcia
          {contentBadge ? ` (${contentBadge})` : ''}
        </Text>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          <Text style={styles.label}>Notatka</Text>
          {readOnly ? (
            note?.trim() ? (
              <Text style={styles.noteReadonly}>{note}</Text>
            ) : (
              <Text style={styles.emptyHint}>Brak notatki.</Text>
            )
          ) : (
            <>
              <TextInput
                style={styles.noteInput}
                multiline
                value={noteText}
                onChangeText={setNoteText}
                placeholder="Opisz nieprawidłowości, usterki, uwagi ze stacji…"
                placeholderTextColor="#999"
                textAlignVertical="top"
              />
              <View style={styles.noteActions}>
                <TouchableOpacity
                  style={[styles.dictateBtn, listening && styles.dictateBtnActive]}
                  onPress={() => (listening ? stop() : void start())}>
                  <Text style={styles.dictateBtnText}>
                    {listening ? '■ Zatrzymaj' : '🎤 Dyktuj'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.saveNoteBtn, (!noteDirty || saving) && styles.btnDisabled]}
                  onPress={() => void handleSaveNote()}
                  disabled={!noteDirty || saving}>
                  <Text style={styles.saveNoteBtnText}>{saving ? '…' : 'Zapisz'}</Text>
                </TouchableOpacity>
                {note?.trim() ? (
                  <TouchableOpacity style={styles.deleteNoteBtn} onPress={handleDeleteNote}>
                    <Text style={styles.deleteNoteBtnText}>Usuń</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </>
          )}

          <Text style={[styles.label, styles.photosLabel]}>Zdjęcia ({photos.length})</Text>
          {photos.length > 0 ? (
            <>
              <Text style={styles.photoHint}>Dotknij miniaturę, aby otworzyć podgląd.</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoStrip}>
                {photos.map((photo, photoIndex) => (
                  <View key={photo.id} style={styles.photoTile}>
                    <TouchableOpacity
                      onPress={() => openViewer(photoIndex)}
                      activeOpacity={0.85}
                      accessibilityLabel={`Podgląd zdjęcia ${photoIndex + 1}`}>
                      <Image
                        source={{ uri: ensureImageUri(photo.uri) }}
                        style={styles.photoImage}
                      />
                    </TouchableOpacity>
                    {!readOnly && (
                      <TouchableOpacity
                        style={styles.photoRemove}
                        onPress={() => handleRemovePhoto(photo)}
                        hitSlop={6}>
                        <Text style={styles.photoRemoveText}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </ScrollView>
            </>
          ) : (
            <Text style={styles.emptyHint}>Brak zdjęć.</Text>
          )}

          {!readOnly && (
            <TouchableOpacity
              style={[styles.addPhotoBtn, addingPhoto && styles.btnDisabled]}
              onPress={handleAddPhoto}
              disabled={addingPhoto}>
              <Text style={styles.addPhotoBtnText}>
                {addingPhoto ? 'Dodawanie…' : '📷 Dodaj zdjęcie'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <PhotoViewerModal
        photos={photos}
        index={viewerIndex}
        visible={viewerVisible}
        onClose={() => setViewerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 14,
    marginBottom: 8,
    borderTopWidth: 1,
    borderTopColor: '#e8ecf0',
    paddingTop: 6,
  },
  wrapEmbedded: {
    marginHorizontal: 0,
    marginBottom: 0,
    marginTop: 10,
    borderTopColor: '#e2e8f0',
    paddingTop: 10,
  },
  toggle: { paddingVertical: 6 },
  toggleEmbedded: { paddingVertical: 4 },
  toggleText: { fontSize: 12, fontWeight: '600', color: '#1565c0' },
  toggleTextEmbedded: { fontSize: 13 },
  body: { paddingBottom: 4 },
  label: { fontSize: 11, fontWeight: '700', color: '#666', marginBottom: 4 },
  photosLabel: { marginTop: 10 },
  photoHint: { fontSize: 11, color: '#888', marginBottom: 6 },
  noteInput: {
    minHeight: 72,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    padding: 8,
    fontSize: 14,
    color: '#222',
  },
  noteReadonly: { fontSize: 14, color: '#333', lineHeight: 20 },
  emptyHint: { fontSize: 12, color: '#999', fontStyle: 'italic', marginBottom: 4 },
  noteActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  dictateBtn: {
    backgroundColor: '#e3f2fd',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  dictateBtnActive: { backgroundColor: '#ffcdd2' },
  dictateBtnText: { fontSize: 12, fontWeight: '600', color: '#1565c0' },
  saveNoteBtn: {
    backgroundColor: '#28a745',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  saveNoteBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  deleteNoteBtn: {
    backgroundColor: '#f8d7da',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  deleteNoteBtnText: { color: '#c62828', fontSize: 12, fontWeight: '600' },
  btnDisabled: { opacity: 0.5 },
  photoStrip: { marginBottom: 8 },
  photoTile: { marginRight: 8, position: 'relative' },
  photoImage: { width: 88, height: 88, borderRadius: 6, backgroundColor: '#eee' },
  photoRemove: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemoveText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  addPhotoBtn: {
    backgroundColor: '#f0f4f8',
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: 'center',
  },
  addPhotoBtnText: { fontSize: 12, fontWeight: '600', color: '#1a3a5c' },
});
