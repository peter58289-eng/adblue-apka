import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { useSpeechDictation } from '../hooks/use-speech-dictation';
import { createDocumentationStyles } from '../styles/documentation-styles';
import { TourAttachment } from '../types/tour';
import { deleteTourPhoto, ensureImageUri, persistTourPhoto } from '../utils/tour-media';
import { PhotoViewerModal } from './PhotoViewerModal';

const MAX_PHOTOS = 12;

type Props = {
  tourId: string;
  storagePrefix: 'loading' | 'unloading' | 'workday';
  note?: string;
  photos?: TourAttachment[];
  readOnly?: boolean;
  embedded?: boolean;
  allowVideo?: boolean;
  allowPdf?: boolean;
  onSave: (updates: { note?: string; photos?: TourAttachment[] }) => Promise<void>;
};

export function DocumentationSection({
  tourId,
  storagePrefix,
  note,
  photos = [],
  readOnly = false,
  embedded = false,
  allowVideo = false,
  allowPdf = false,
  onSave,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createDocumentationStyles(colors), [colors]);
  const [expanded, setExpanded] = useState(Boolean(note?.trim() || photos.length));
  const [noteText, setNoteText] = useState(note ?? '');
  const [saving, setSaving] = useState(false);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  useEffect(() => {
    setNoteText(note ?? '');
  }, [note]);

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

  const pickPhoto = async (fromCamera: boolean, asVideo = false) => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Limit', `Maksymalnie ${MAX_PHOTOS} plików.`);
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
      const mediaTypes = asVideo
        ? (['videos'] as const)
        : allowVideo
          ? (['images', 'videos'] as const)
          : (['images'] as const);

      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({
            quality: 0.8,
            allowsEditing: false,
            mediaTypes: asVideo ? ['videos'] : ['images'],
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: [...mediaTypes],
            quality: 0.8,
            allowsEditing: false,
          });
      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      const kind: 'image' | 'video' =
        asset.type === 'video' || asVideo || (asset.uri && /\.(mp4|mov|m4v)$/i.test(asset.uri))
          ? 'video'
          : 'image';

      const attachment = await persistTourPhoto(asset.uri, tourId, storagePrefix, kind);
      await onSave({ note: note?.trim() || undefined, photos: [...photos, attachment] });
    } catch {
      Alert.alert('Błąd', 'Nie udało się dodać pliku.');
    } finally {
      setAddingPhoto(false);
    }
  };

  const pickPdf = async () => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Limit', `Maksymalnie ${MAX_PHOTOS} plików.`);
      return;
    }
    setAddingPhoto(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const attachment = await persistTourPhoto(
        asset.uri,
        tourId,
        storagePrefix,
        'pdf',
        asset.name,
      );
      await onSave({ note: note?.trim() || undefined, photos: [...photos, attachment] });
    } catch {
      Alert.alert('Błąd', 'Nie udało się dodać PDF.');
    } finally {
      setAddingPhoto(false);
    }
  };

  const handleAddPhoto = () => {
    const options: { text: string; onPress?: () => void; style?: 'cancel' }[] = [
      { text: 'Zdjęcie — aparat', onPress: () => void pickPhoto(true, false) },
      { text: 'Zdjęcie — galeria', onPress: () => void pickPhoto(false, false) },
    ];
    if (allowVideo) {
      options.push(
        { text: 'Film — aparat', onPress: () => void pickPhoto(true, true) },
        { text: 'Film — galeria', onPress: () => void pickPhoto(false, true) },
      );
    }
    if (allowPdf) {
      options.push({ text: 'PDF', onPress: () => void pickPdf() });
    }
    options.push({ text: 'Anuluj', style: 'cancel' });
    Alert.alert('Dodaj media', 'Wybierz źródło', options);
  };

  const handleRemovePhoto = (photo: TourAttachment) => {
    Alert.alert('Usuń plik', 'Czy na pewno usunąć ten plik?', [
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
    photos.length > 0 ? `${photos.length} plik.` : '',
    note?.trim() ? 'notatka' : '',
  ]
    .filter(Boolean)
    .join(', ');

  const viewablePhotos = photos.filter((p) => p.kind !== 'pdf');

  const openViewer = (index: number) => {
    const photo = photos[index];
    if (photo?.kind === 'pdf') {
      const uri = photo.uri.startsWith('file://') ? photo.uri : `file://${photo.uri}`;
      void Linking.openURL(uri).catch(() => {
        Alert.alert('PDF', 'Nie udało się otworzyć pliku PDF.');
      });
      return;
    }
    const viewIndex = viewablePhotos.findIndex((p) => p.id === photo.id);
    setViewerIndex(Math.max(0, viewIndex));
    setViewerVisible(true);
  };

  const addBtnLabel = allowPdf
    ? '📷 Dodaj zdjęcie / film / PDF'
    : allowVideo
      ? '📷 Dodaj zdjęcie / film'
      : '📷 Dodaj zdjęcie';

  return (
    <View style={[styles.wrap, embedded && styles.wrapEmbedded]}>
      <TouchableOpacity
        style={[styles.toggle, embedded && styles.toggleEmbedded]}
        onPress={() => setExpanded((v) => !v)}
        activeOpacity={0.7}>
        <Text style={[styles.toggleText, embedded && styles.toggleTextEmbedded]}>
          {expanded ? 'Zwiń' : 'Rozwiń'} · Notatki i media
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
                placeholder="Opisz nieprawidłowości, usterki, uwagi…"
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

          <Text style={[styles.label, styles.photosLabel]}>Załączniki ({photos.length})</Text>
          {photos.length > 0 ? (
            <>
              <Text style={styles.photoHint}>Dotknij miniaturę, aby otworzyć podgląd.</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoStrip}>
                {photos.map((photo, photoIndex) => (
                  <View key={photo.id} style={styles.photoTile}>
                    <TouchableOpacity
                      onPress={() => openViewer(photoIndex)}
                      activeOpacity={0.85}
                      accessibilityLabel={`Podgląd ${photoIndex + 1}`}>
                      {photo.kind === 'video' ? (
                        <View
                          style={[
                            styles.photoImage,
                            {
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: '#263238',
                            },
                          ]}>
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 22 }}>▶</Text>
                        </View>
                      ) : photo.kind === 'pdf' ? (
                        <View
                          style={[
                            styles.photoImage,
                            {
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: '#b71c1c',
                            },
                          ]}>
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>PDF</Text>
                        </View>
                      ) : (
                        <Image
                          source={{ uri: ensureImageUri(photo.uri) }}
                          style={styles.photoImage}
                        />
                      )}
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
            <Text style={styles.emptyHint}>Brak załączników.</Text>
          )}

          {!readOnly && (
            <TouchableOpacity
              style={[styles.addPhotoBtn, addingPhoto && styles.btnDisabled]}
              onPress={handleAddPhoto}
              disabled={addingPhoto}>
              <Text style={styles.addPhotoBtnText}>{addingPhoto ? 'Dodawanie…' : addBtnLabel}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <PhotoViewerModal
        photos={viewablePhotos}
        index={viewerIndex}
        visible={viewerVisible}
        onClose={() => setViewerVisible(false)}
      />
    </View>
  );
}
