import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createImportantNotesStyles } from '../styles/important-notes-styles';
import { WorkTimeArchiveEntry } from '../types/work-time-archive';
import { formatDatePL, formatTimePL } from '../types/tour';
import {
  loadWorkTimeArchive,
  removeWorkTimeArchiveEntry,
  shareWorkTimeArchivePdf,
} from '../utils/work-time-archive-storage';

export function WorkTimeArchivePanel() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createImportantNotesStyles(colors), [colors]);
  const [entries, setEntries] = useState<WorkTimeArchiveEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const storage = await loadWorkTimeArchive();
    setEntries(storage.entries);
    setReady(true);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openPdf = (entry: WorkTimeArchiveEntry) => {
    setBusyId(entry.id);
    void (async () => {
      try {
        await shareWorkTimeArchivePdf(entry);
      } catch {
        Alert.alert('PDF', 'Nie udało się otworzyć pliku.');
      } finally {
        setBusyId(null);
      }
    })();
  };

  const confirmRemove = (entry: WorkTimeArchiveEntry) => {
    Alert.alert('Usuń PDF', `Usunąć „${entry.title}” z archiwum?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await removeWorkTimeArchiveEntry(entry.id);
            await reload();
          })();
        },
      },
    ]);
  };

  if (!ready) {
    return (
      <View style={[styles.panel, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.panel} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text
        style={{
          fontSize: 12,
          color: colors.textMuted,
          marginHorizontal: 16,
          marginBottom: 10,
          marginTop: 4,
        }}>
        PDF czasu pracy zapisane przy generowaniu. Możesz je ponownie udostępnić.
      </Text>
      {entries.length === 0 ? (
        <View style={styles.emptyBlock}>
          <Text style={styles.emptyTitle}>Brak PDF w archiwum</Text>
          <Text style={styles.emptyText}>
            Wygeneruj PDF w zakładce Czas pracy — trafi tu automatycznie.
          </Text>
        </View>
      ) : (
        entries.map((entry) => (
          <View key={entry.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardHeaderMain}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {entry.title}
                </Text>
                <Text style={styles.cardMeta}>
                  {formatDatePL(entry.createdAt)} · {formatTimePL(entry.createdAt)}
                </Text>
                <Text style={styles.cardMeta}>Okres: {entry.periodLabel}</Text>
              </View>
            </View>
            <View style={[styles.actionsRow, { paddingHorizontal: 12, paddingBottom: 12 }]}>
              <TouchableOpacity
                style={[styles.attachBtn, busyId === entry.id && { opacity: 0.6 }]}
                disabled={busyId === entry.id}
                onPress={() => openPdf(entry)}>
                <Text style={styles.attachBtnText}>
                  {busyId === entry.id ? '…' : '📄 Otwórz / Udostępnij'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.attachBtn} onPress={() => confirmRemove(entry)}>
                <Text style={[styles.attachBtnText, { color: colors.danger }]}>Usuń</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}
