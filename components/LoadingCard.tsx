import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { formatDatePL, formatTimePL, LoadingInfo, TourAttachment } from '../types/tour';
import { DocumentationSection } from './DocumentationSection';

type Props = {
  index: number;
  loading: LoadingInfo;
  tourId: string;
  readOnly?: boolean;
  onEdit?: () => void;
  onRemove?: () => void;
  onSaveDocumentation: (updates: { note?: string; photos?: TourAttachment[] }) => Promise<void>;
};

export function LoadingCard({
  index,
  loading,
  tourId,
  readOnly = false,
  onEdit,
  onRemove,
  onSaveDocumentation,
}: Props) {
  const hasDocumentation = Boolean(loading.note?.trim() || loading.photos?.length);
  const [collapsed, setCollapsed] = useState(true);

  if (collapsed) {
    return (
      <View style={[styles.card, styles.cardCollapsed]}>
        <TouchableOpacity
          style={styles.collapsedMain}
          onPress={() => setCollapsed(false)}
          activeOpacity={0.8}>
          <View style={styles.collapsedHeader}>
            <Text style={styles.cardIndex}>#{index + 1}</Text>
            <Text style={styles.collapseHint}>Rozwiń</Text>
          </View>

          <Text style={styles.collapsedLocation}>{loading.location}</Text>

          <View style={styles.collapsedStats}>
            {loading.loadingNumber ? (
              <View style={styles.collapsedStatRow}>
                <Text style={styles.collapsedStatLabel}>Nr załadunku</Text>
                <Text style={styles.collapsedStatValue}>{loading.loadingNumber}</Text>
              </View>
            ) : null}
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Data</Text>
              <Text style={styles.collapsedStatValue}>{formatDatePL(loading.dateTime)}</Text>
            </View>
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Godzina</Text>
              <Text style={styles.collapsedStatValue}>{formatTimePL(loading.dateTime)}</Text>
            </View>
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Załadowano</Text>
              <Text style={[styles.collapsedStatValue, styles.litersHighlight]}>
                {loading.liters.toLocaleString('pl-PL')} L
              </Text>
            </View>
          </View>

          {hasDocumentation ? (
            <Text style={styles.collapsedDocHint}>Dokumentacja: notatki lub zdjęcia</Text>
          ) : null}
        </TouchableOpacity>

        {!readOnly && onEdit && onRemove && (
          <View style={styles.collapsedActions}>
            <TouchableOpacity onPress={onEdit} hitSlop={8}>
              <Text style={styles.actionEdit}>Edytuj</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onRemove} hitSlop={8}>
              <Text style={styles.actionDelete}>Usuń</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardIndex}>#{index + 1}</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => setCollapsed(true)} hitSlop={8} style={styles.headerActionPad}>
            <Text style={styles.actionMuted}>Zwiń</Text>
          </TouchableOpacity>
          {!readOnly && onEdit && onRemove && (
            <>
              <TouchableOpacity onPress={onEdit} hitSlop={8} style={styles.headerActionPad}>
                <Text style={styles.actionEdit}>Edytuj</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onRemove} hitSlop={8} style={styles.headerActionPad}>
                <Text style={styles.actionDelete}>Usuń</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      <Text style={styles.expandedLocation}>{loading.location}</Text>

      <View style={styles.expandedStats}>
        {loading.loadingNumber ? (
          <View style={styles.collapsedStatRow}>
            <Text style={styles.collapsedStatLabel}>Nr załadunku</Text>
            <Text style={styles.collapsedStatValue}>{loading.loadingNumber}</Text>
          </View>
        ) : null}
        <View style={styles.collapsedStatRow}>
          <Text style={styles.collapsedStatLabel}>Data i godzina</Text>
          <Text style={styles.collapsedStatValue}>
            {formatDatePL(loading.dateTime)} · {formatTimePL(loading.dateTime)}
          </Text>
        </View>
        <View style={styles.collapsedStatRow}>
          <Text style={styles.collapsedStatLabel}>Załadowano</Text>
          <Text style={[styles.collapsedStatValue, styles.litersHighlight]}>
            {loading.liters.toLocaleString('pl-PL')} L
          </Text>
        </View>
      </View>

      <DocumentationSection
        tourId={tourId}
        storagePrefix="loading"
        note={loading.note}
        photos={loading.photos}
        readOnly={readOnly}
        embedded
        onSave={onSaveDocumentation}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fafafa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    marginHorizontal: 14,
    marginBottom: 10,
    padding: 12,
  },
  cardCollapsed: {
    backgroundColor: '#eef4fb',
    borderColor: '#b8d4f0',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  collapsedMain: { flex: 1 },
  collapsedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  collapsedLocation: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a3a5c',
    lineHeight: 20,
  },
  collapsedStats: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#d0e3f7',
    gap: 6,
  },
  expandedStats: {
    marginTop: 8,
    marginBottom: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e8ecf0',
    gap: 6,
  },
  collapsedStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  collapsedStatLabel: { fontSize: 13, color: '#555', fontWeight: '500' },
  collapsedStatValue: { fontSize: 13, fontWeight: '700', color: '#1a3a5c' },
  litersHighlight: { color: '#1565c0' },
  collapsedDocHint: { fontSize: 11, color: '#666', marginTop: 8, fontStyle: 'italic' },
  collapsedActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#d0e3f7',
  },
  collapseHint: { fontSize: 12, color: '#1565c0', fontWeight: '600' },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardIndex: { fontWeight: '700', color: '#1a3a5c', fontSize: 14 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerActionPad: { paddingHorizontal: 4, paddingVertical: 2 },
  actionEdit: { fontSize: 12, color: '#1565c0', fontWeight: '600' },
  actionMuted: { fontSize: 12, color: '#666', fontWeight: '600' },
  actionDelete: { fontSize: 12, color: '#c62828', fontWeight: '600' },
  expandedLocation: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    lineHeight: 20,
    marginBottom: 4,
  },
});
