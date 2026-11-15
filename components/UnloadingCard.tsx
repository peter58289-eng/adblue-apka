import { useEffect, useMemo, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createUnloadingCardStyles } from '../styles/unloading-card-styles';
import {
  formatAddressForNav,
  formatGoogleMapsCoords,
  hasValidCoords,
  openGoogleMaps,
  resolveCoordinates,
} from '../utils/open-navigation';
import {
  formatDatePL,
  formatDateTimePL,
  formatTimePL,
  TourAttachment,
  UnloadingOrder,
  unloadingStatusLabel,
} from '../types/tour';
import { CardTitleRow, CardToolbar } from './CardToolbar';
import { DocumentationSection } from './DocumentationSection';

function formatDiffLiters(diff: number): string {
  const formatted = diff.toLocaleString('pl-PL');
  return diff > 0 ? `+${formatted}` : formatted;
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
  /** Zapis współrzędnych po geokodowaniu (opcjonalnie). */
  onCoordsResolved?: (latitude: number, longitude: number) => void | Promise<void>;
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
  onCoordsResolved,
  prepMode = false,
  readOnly = false,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createUnloadingCardStyles(colors), [colors]);
  const diffColor = (diff: number) =>
    diff < 0 ? colors.diffNegative : diff > 0 ? colors.diffPositive : colors.diffNeutral;
  const [text, setText] = useState(order.actualLiters ? String(order.actualLiters) : '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const isEnRoute = !prepMode && order.status === 'en_route';
  const isCompleted = order.status === 'completed' && order.actualLiters > 0;
  const isCollapsible = !readOnly && !prepMode;
  const [collapsed, setCollapsed] = useState(isCollapsible);
  const [addressCopied, setAddressCopied] = useState(false);
  const [coordsCopied, setCoordsCopied] = useState(false);
  const [coordsBusy, setCoordsBusy] = useState(false);
  const [localCoords, setLocalCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(() =>
    hasValidCoords(order.latitude, order.longitude)
      ? { latitude: order.latitude as number, longitude: order.longitude as number }
      : null,
  );

  useEffect(() => {
    setText(order.actualLiters ? String(order.actualLiters) : '');
    if (isCompleted && isCollapsible) setCollapsed(true);
  }, [order.actualLiters, isCompleted, isCollapsible]);

  useEffect(() => {
    if (hasValidCoords(order.latitude, order.longitude)) {
      setLocalCoords({
        latitude: order.latitude as number,
        longitude: order.longitude as number,
      });
      return;
    }
    setLocalCoords(null);
    if (!order.address.trim()) return;

    let cancelled = false;
    setCoordsBusy(true);
    void (async () => {
      try {
        const resolved = await resolveCoordinates(order.address);
        if (cancelled || !resolved) return;
        setLocalCoords(resolved);
        await onCoordsResolved?.(resolved.latitude, resolved.longitude);
      } finally {
        if (!cancelled) setCoordsBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // onCoordsResolved celowo pominięte — unikamy pętli przy inline callbacku
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, order.address, order.latitude, order.longitude]);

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
    if (isCollapsible) setCollapsed(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const openMaps = () => {
    openGoogleMaps(order.address);
  };

  const copyAddress = async () => {
    const textToCopy = formatAddressForNav(order.address);
    if (!textToCopy) {
      Alert.alert('Brak adresu', 'Ten rozładunek nie ma adresu do skopiowania.');
      return;
    }
    try {
      await Clipboard.setStringAsync(textToCopy);
      setAddressCopied(true);
      setTimeout(() => setAddressCopied(false), 2000);
    } catch {
      Alert.alert('Błąd', 'Nie udało się skopiować adresu.');
    }
  };

  const coordsText = localCoords
    ? formatGoogleMapsCoords(localCoords.latitude, localCoords.longitude)
    : null;

  const copyCoords = async () => {
    if (!coordsText) {
      Alert.alert('GPS', 'Brak współrzędnych do skopiowania.');
      return;
    }
    try {
      await Clipboard.setStringAsync(coordsText);
      setCoordsCopied(true);
      setTimeout(() => setCoordsCopied(false), 2000);
    } catch {
      Alert.alert('Błąd', 'Nie udało się skopiować współrzędnych.');
    }
  };

  const diff = order.actualLiters - order.plannedLiters;
  const statusStyle = prepMode
    ? styles.statusPrep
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

  const showCollapsed = isCollapsible && collapsed;

  const toolbar = readOnly ? null : (
    <CardToolbar
      collapsed={collapsed}
      showToggle={isCollapsible}
      onToggle={() => setCollapsed((v) => !v)}
      onEdit={onEdit}
      onRemove={confirmRemove}
      move={{ index, total, onMoveUp, onMoveDown }}
    />
  );

  return (
    <View
      style={[
        styles.card,
        showCollapsed && styles.cardCollapsed,
        order.status === 'pending' && styles.cardPending,
        isEnRoute && styles.cardEnRoute,
      ]}>
      <CardTitleRow
        index={index}
        statusText={statusText}
        statusStyle={[styles.cardStatus, statusStyle]}
        toolbar={toolbar}
      />

      <View style={styles.addressRow}>
        <Text style={styles.cardAddress}>{order.address}</Text>
        <TouchableOpacity
          onPress={() => void copyAddress()}
          style={styles.copyAddressBtn}
          hitSlop={8}
          accessibilityLabel="Kopiuj adres rozładunku">
          <Text style={styles.copyAddressBtnText}>{addressCopied ? 'Skopiowano' : 'Kopiuj'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.coordsRow}>
        <Text style={styles.coordsLabel}>GPS:</Text>
        <Text style={styles.coordsValue} selectable>
          {coordsBusy && !coordsText
            ? 'Szukam…'
            : coordsText ?? 'niedostępne'}
        </Text>
        {coordsText ? (
          <TouchableOpacity
            onPress={() => void copyCoords()}
            style={styles.copyAddressBtn}
            hitSlop={8}
            accessibilityLabel="Kopiuj współrzędne GPS">
            <Text style={styles.copyAddressBtnText}>
              {coordsCopied ? 'Skopiowano' : 'Kopiuj'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {showCollapsed ? (
        <View style={[styles.collapsedStats, styles.statsCollapsed]}>
          <View style={styles.collapsedStatRow}>
            <Text style={styles.collapsedStatLabel}>Plan</Text>
            <Text style={styles.collapsedStatValue}>{order.plannedLiters.toLocaleString('pl-PL')} L</Text>
          </View>
          {isCompleted ? (
            <>
              <View style={styles.collapsedStatRow}>
                <Text style={styles.collapsedStatLabel}>Rozładowano</Text>
                <Text style={styles.collapsedStatValue}>{order.actualLiters.toLocaleString('pl-PL')} L</Text>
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
            </>
          ) : order.arrivedAt ? (
            <View style={styles.collapsedStatRow}>
              <Text style={styles.collapsedStatLabel}>Przyjazd</Text>
              <Text style={styles.collapsedStatValue}>{formatTimePL(order.arrivedAt)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {(order.note?.trim() || order.photos?.length) && showCollapsed ? (
        <Text style={styles.collapsedDocHint}>Dokumentacja: notatki lub zdjęcia</Text>
      ) : null}

      {!showCollapsed && (
        <>
          {order.scannedAt && (
            <Text style={styles.cardDate}>Zlecenie: {formatDatePL(order.scannedAt)}</Text>
          )}

          <View style={styles.planRow}>
            <Text style={styles.planLabel}>Plan:</Text>
            <Text style={styles.planValue}>{order.plannedLiters.toLocaleString('pl-PL')} L</Text>
          </View>

          <View style={styles.navLinks}>
            <TouchableOpacity onPress={openMaps} style={styles.navLinkBtn}>
              <Text style={styles.navLinkText}>Google Maps</Text>
            </TouchableOpacity>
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
            <View style={[styles.actualBox, isEnRoute && styles.actualBoxEnRoute]}>
              <Text style={[styles.actualBoxTitle, isEnRoute && styles.actualBoxTitleEnRoute]}>
                {isEnRoute ? 'Wpisz litry rozładunku' : 'Rozładowane [l]'}
              </Text>
              <View style={styles.actualRow}>
                <Text style={styles.actualLabel}>Litry:</Text>
                <TextInput
                  style={[styles.actualInput, isEnRoute && styles.actualInputEnRoute]}
                  keyboardType="numeric"
                  returnKeyType="done"
                  value={text}
                  onChangeText={setText}
                  onSubmitEditing={() => void handleSave()}
                  placeholder="np. 2500"
                  placeholderTextColor={colors.placeholder}
                  editable={!readOnly}
                />
                {!readOnly && (
                  <TouchableOpacity
                    style={[styles.saveLitersBtn, saving && styles.saveLitersBtnDisabled]}
                    onPress={() => void handleSave()}
                    disabled={saving}>
                    <Text style={styles.saveLitersBtnText}>
                      {saved ? 'OK' : saving ? '…' : 'Zapisz'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {order.completedAt && (
            <Text style={styles.timeRow}>Zakończono: {formatDateTimePL(order.completedAt)}</Text>
          )}

          {order.actualLiters > 0 && (
            <Text
              style={[
                styles.cardDiff,
                {
                  color:
                    diff < 0 ? colors.diffNegative : diff > 0 ? colors.diffPositive : colors.diffNeutral,
                },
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
            allowVideo
            allowPdf
            onSave={onSaveDocumentation}
          />
        </>
      )}
    </View>
  );
}
