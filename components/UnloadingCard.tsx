import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { openGoogleMaps, openTomTomNavigation } from '../utils/open-navigation';
import {
  formatDatePL,
  formatDateTimePL,
  formatTimePL,
  TourAttachment,
  UnloadingOrder,
  unloadingStatusLabel,
} from '../types/tour';
import { DocumentationSection } from './DocumentationSection';

function formatDiffLiters(diff: number): string {
  const formatted = diff.toLocaleString('pl-PL');
  return diff > 0 ? `+${formatted}` : formatted;
}

function diffColor(diff: number): string {
  if (diff < 0) return '#dc3545';
  if (diff > 0) return '#28a745';
  return '#333';
}

type Props = {
  index: number;
  total: number;
  order: UnloadingOrder;
  tourId: string;
  onArrived: () => Promise<void>;
  onSaveLiters: (liters: number) => Promise<void>;
  onSaveDocumentation: (updates: { note?: string; photos?: TourAttachment[] }) => Promise<void>;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onEdit: () => void;
  onRemove: () => void;
  prepMode?: boolean;
  readOnly?: boolean;
};

export function UnloadingCard({
  index,
  total,
  order,
  tourId,
  onArrived,
  onSaveLiters,
  onSaveDocumentation,
  onMoveUp,
  onMoveDown,
  onEdit,
  onRemove,
  prepMode = false,
  readOnly = false,
}: Props) {
  const [text, setText] = useState(order.actualLiters ? String(order.actualLiters) : '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const isCompleted = order.status === 'completed' && order.actualLiters > 0;
  const [collapsed, setCollapsed] = useState(isCompleted && !readOnly);
  const [openingTomTom, setOpeningTomTom] = useState(false);

  useEffect(() => {
    setText(order.actualLiters ? String(order.actualLiters) : '');
    if (isCompleted && !readOnly) setCollapsed(true);
  }, [order.actualLiters, isCompleted, readOnly]);

  const handleSave = async () => {
    const liters = parseFloat(text.replace(',', '.')) || 0;
    if (liters <= 0) {
      Alert.alert('Błąd', 'Podaj ilość litrów większą od 0.');
      return;
    }
    setSaving(true);
    await onSaveLiters(liters);
    setSaving(false);
    setSaved(true);
    if (!readOnly) setCollapsed(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const openMaps = () => {
    openGoogleMaps(order.address);
  };

  const openTomTom = async () => {
    setOpeningTomTom(true);
    try {
      await openTomTomNavigation(order.address);
    } finally {
      setOpeningTomTom(false);
    }
  };

  const diff = order.actualLiters - order.plannedLiters;
  const statusStyle = prepMode
    ? styles.statusPending
    : order.status === 'completed'
      ? styles.statusDone
      : order.status === 'en_route'
        ? styles.statusEnRoute
        : styles.statusPending;
  const statusText = prepMode ? 'Do realizacji' : unloadingStatusLabel(order.status);

  const confirmRemove = () => {
    Alert.alert('Usuń rozładunek', 'Czy na pewno usunąć?', [
      { text: 'Anuluj', style: 'cancel' },
      { text: 'Usuń', style: 'destructive', onPress: onRemove },
    ]);
  };

  if (collapsed && isCompleted) {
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

          <Text style={styles.collapsedAddress}>{order.address}</Text>

          <View style={styles.collapsedStats}>
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Plan</Text>
              <Text style={styles.collapsedStatValue}>
                {order.plannedLiters.toLocaleString('pl-PL')} L
              </Text>
            </View>
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Rozładowano</Text>
              <Text style={styles.collapsedStatValue}>
                {order.actualLiters.toLocaleString('pl-PL')} L
              </Text>
            </View>
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Różnica</Text>
              <Text style={[styles.collapsedStatValue, { color: diffColor(diff) }]}>
                {formatDiffLiters(diff)} L
              </Text>
            </View>
            {order.completedAt ? (
              <View style={styles.collapsedStatRow}>
                <Text style={styles.collapsedStatLabel}>Zakończono</Text>
                <Text style={styles.collapsedStatValue}>{formatTimePL(order.completedAt)}</Text>
              </View>
            ) : null}
          </View>

          {(order.note?.trim() || order.photos?.length) ? (
            <Text style={styles.collapsedDocHint}>Dokumentacja: notatki lub zdjęcia</Text>
          ) : null}
        </TouchableOpacity>
        {!readOnly && (
          <View style={styles.collapsedActions}>
            <TouchableOpacity onPress={onEdit} hitSlop={8}>
              <Text style={styles.actionEdit}>Edytuj</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        order.status === 'pending' && styles.cardPending,
        order.status === 'en_route' && styles.cardEnRoute,
      ]}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardIndex}>#{index + 1}</Text>
        <Text style={[styles.cardStatus, statusStyle]}>{statusText}</Text>
        {!readOnly && (
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={onMoveUp}
              disabled={index === 0}
              style={[styles.orderBtn, index === 0 && styles.orderBtnDisabled]}>
              <Text style={styles.orderBtnText}>↑</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onMoveDown}
              disabled={index >= total - 1}
              style={[styles.orderBtn, index >= total - 1 && styles.orderBtnDisabled]}>
              <Text style={styles.orderBtnText}>↓</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onEdit} hitSlop={8} style={styles.headerActionPad}>
              <Text style={styles.actionEdit}>Edytuj</Text>
            </TouchableOpacity>
            {isCompleted && (
              <TouchableOpacity onPress={() => setCollapsed(true)} hitSlop={8} style={styles.headerActionPad}>
                <Text style={styles.actionMuted}>Zwiń</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={confirmRemove} hitSlop={8} style={styles.headerActionPad}>
              <Text style={styles.actionDelete}>Usuń</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {order.scannedAt && (
        <Text style={styles.cardDate}>Zlecenie: {formatDatePL(order.scannedAt)}</Text>
      )}

      <Text style={styles.cardAddress}>{order.address}</Text>
      <View style={styles.navLinks}>
        <TouchableOpacity onPress={openMaps} style={styles.navLinkBtn}>
          <Text style={styles.navLinkText}>Google Maps</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void openTomTom()}
          style={[styles.navLinkBtn, styles.navLinkTomTom]}
          disabled={openingTomTom}>
          <Text style={styles.navLinkTomTomText}>
            {openingTomTom ? 'TomTom…' : 'TomTom'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.cardMeta}>
        <Text style={styles.cardMetaLabel}>Plan:</Text>
        <Text style={styles.cardMetaValue}>{order.plannedLiters.toLocaleString('pl-PL')} L</Text>
      </View>

      {order.arrivedAt && (
        <Text style={styles.timeRow}>Przyjazd: {formatDateTimePL(order.arrivedAt)}</Text>
      )}

      {!readOnly && order.status !== 'completed' && !prepMode && (
        <TouchableOpacity style={styles.arrivedBtn} onPress={() => void onArrived()}>
          <Text style={styles.arrivedBtnText}>Przyjazd</Text>
        </TouchableOpacity>
      )}

      {!prepMode && (
      <View style={styles.actualRow}>
        <Text style={styles.actualLabel}>Rozładowane [l]:</Text>
        <TextInput
          style={styles.actualInput}
          keyboardType="numeric"
          returnKeyType="done"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void handleSave()}
          placeholder="np. 2500"
          placeholderTextColor="#aaa"
          editable={!readOnly}
        />
        {!readOnly && (
          <TouchableOpacity
            style={[styles.saveLitersBtn, saving && styles.saveLitersBtnDisabled]}
            onPress={() => void handleSave()}
            disabled={saving}>
            <Text style={styles.saveLitersBtnText}>{saved ? 'OK' : saving ? '…' : 'Zapisz'}</Text>
          </TouchableOpacity>
        )}
      </View>
      )}

      {order.completedAt && (
        <Text style={styles.timeRow}>Zakończono: {formatDateTimePL(order.completedAt)}</Text>
      )}

      {order.actualLiters > 0 && (
        <Text
          style={[
            styles.cardDiff,
            { color: diff < 0 ? '#dc3545' : diff > 0 ? '#28a745' : '#333' },
          ]}>
          Różnica: {diff > 0 ? `+${diff}` : diff} L
        </Text>
      )}

      <DocumentationSection
        tourId={tourId}
        storagePrefix="unloading"
        note={order.note}
        photos={order.photos}
        readOnly={readOnly}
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
  cardPending: { borderColor: '#ffc107', backgroundColor: '#fffdf5' },
  cardEnRoute: { borderColor: '#007BFF', backgroundColor: '#f5f9ff' },
  cardCollapsed: { backgroundColor: '#eef6ee', borderColor: '#c3e6c3', paddingVertical: 10, paddingHorizontal: 12 },
  collapsedMain: { flex: 1 },
  collapsedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  collapsedAddress: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a3a5c',
    lineHeight: 20,
  },
  collapsedStats: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#d4e8d4',
    gap: 6,
  },
  collapsedStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  collapsedStatLabel: { fontSize: 13, color: '#555', fontWeight: '500' },
  collapsedStatValue: { fontSize: 13, fontWeight: '700', color: '#1a3a5c' },
  collapsedDocHint: { fontSize: 11, color: '#666', marginTop: 8, fontStyle: 'italic' },
  collapsedActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#d4e8d4' },
  collapseHint: { fontSize: 12, color: '#1565c0', fontWeight: '600' },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8, flexWrap: 'wrap', gap: 4 },
  cardIndex: { fontWeight: '700', color: '#1a3a5c', fontSize: 14, marginRight: 4 },
  cardStatus: { flex: 1, minWidth: 90, fontSize: 12, fontWeight: '600' },
  headerActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2 },
  headerActionPad: { paddingHorizontal: 4, paddingVertical: 2 },
  orderBtn: {
    backgroundColor: '#e9ecef',
    borderRadius: 4,
    width: 26,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderBtnDisabled: { opacity: 0.3 },
  orderBtnText: { fontSize: 13, fontWeight: '700', color: '#1a3a5c' },
  actionEdit: { fontSize: 11, color: '#1565c0', fontWeight: '600' },
  actionMuted: { fontSize: 11, color: '#666', fontWeight: '600' },
  actionDelete: { fontSize: 11, color: '#c62828', fontWeight: '600' },
  statusDone: { color: '#28a745' },
  statusPending: { color: '#e6a800' },
  statusEnRoute: { color: '#007BFF' },
  cardDate: { fontSize: 12, color: '#666', marginBottom: 6 },
  cardAddress: { fontSize: 14, color: '#333', lineHeight: 20, marginBottom: 6 },
  navLinks: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  navLinkBtn: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 5,
    backgroundColor: '#e8f0fe',
  },
  navLinkText: { fontSize: 11, color: '#1565c0', fontWeight: '600' },
  navLinkTomTom: { backgroundColor: '#fce8e6' },
  navLinkTomTomText: { fontSize: 11, color: '#c62828', fontWeight: '600' },
  cardMeta: { flexDirection: 'row', marginBottom: 8 },
  cardMetaLabel: { fontSize: 13, color: '#666', marginRight: 6 },
  cardMetaValue: { fontSize: 13, fontWeight: '700', color: '#1a3a5c' },
  timeRow: { fontSize: 12, color: '#555', marginBottom: 6 },
  arrivedBtn: {
    backgroundColor: '#007BFF',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 5,
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  arrivedBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  actualRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actualLabel: { fontSize: 12, fontWeight: '600', color: '#555', flexShrink: 0 },
  actualInput: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#007BFF',
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  saveLitersBtn: {
    backgroundColor: '#28a745',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    minWidth: 48,
    alignItems: 'center',
  },
  saveLitersBtnDisabled: { opacity: 0.6 },
  saveLitersBtnText: { color: '#fff', fontWeight: '700', fontSize: 11 },
  cardDiff: { marginTop: 8, fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
