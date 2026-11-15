import * as Location from 'expo-location';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { useFuelings } from '../hooks/use-fuelings';
import { createFuelingStyles } from '../styles/fueling-styles';
import { Fueling, FuelingPlace } from '../types/fueling';
import { exportFuelingsPdf, type FuelingsPdfScope } from '../utils/fuelings-pdf';
import {
  calcConsumptionPer100km,
  computeFuelingStats,
  findPreviousFueling,
  formatDatePL,
  formatLPer100,
  listVehicleRegistrations,
  monthRange,
  sameVehicle,
  todayIsoDate,
  weekRange,
} from '../utils/fuelings-storage';

/** Pusty string = wszystkie pojazdy */
const VEHICLE_ALL = '';

type Draft = {
  date: string;
  vehicleRegistration: string;
  odometerKm: string;
  liters: string;
  place: FuelingPlace;
  note: string;
};

type StatsPreset = 'all' | 'week' | 'month' | 'custom';

function toDraft(entry: Fueling): Draft {
  return {
    date: entry.date,
    vehicleRegistration: entry.vehicleRegistration,
    odometerKm: entry.odometerKm != null ? String(entry.odometerKm) : '',
    liters: entry.liters != null ? String(entry.liters) : '',
    place: { ...entry.place },
    note: entry.note ?? '',
  };
}

function parseNumber(value: string): number | null {
  const n = parseFloat(value.replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
}

async function capturePlace(): Promise<FuelingPlace | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    Alert.alert('Lokalizacja', 'Brak uprawnień do GPS.');
    return null;
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  const { latitude, longitude } = position.coords;

  let address = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  let country = '';

  try {
    const places = await Location.reverseGeocodeAsync({ latitude, longitude });
    const p = places[0];
    if (p) {
      const parts = [p.name, p.street, p.streetNumber, p.postalCode, p.city || p.subregion]
        .filter(Boolean)
        .join(' ');
      if (parts.trim()) address = parts.trim();
      country = (p.country || p.isoCountryCode || '').trim();
    }
  } catch {
    // współrzędne jako adres
  }

  return { address, country, latitude, longitude };
}

export function FuelingsScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createFuelingStyles(colors), [colors]);
  const { height: windowHeight } = useWindowDimensions();
  const fuelingsApi = useFuelings();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const today = todayIsoDate();
  const [statsPreset, setStatsPreset] = useState<StatsPreset>('all');
  const [statsFrom, setStatsFrom] = useState(() => monthRange(today).from);
  const [statsTo, setStatsTo] = useState(() => monthRange(today).to);
  const [pdfDay, setPdfDay] = useState(today);
  const [pdfFrom, setPdfFrom] = useState(() => monthRange(today).from);
  const [pdfTo, setPdfTo] = useState(() => monthRange(today).to);
  const [exporting, setExporting] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<string | null>(null);
  const [vehicleMenuOpen, setVehicleMenuOpen] = useState(false);

  useEffect(() => {
    if (!editingId) {
      setDraft(null);
      return;
    }
    const entry = fuelingsApi.getFueling(editingId);
    if (entry) setDraft(toDraft(entry));
  }, [editingId]);

  const vehicles = useMemo(
    () => listVehicleRegistrations(fuelingsApi.fuelings),
    [fuelingsApi.fuelings],
  );

  // Domyślnie: ostatnio używany pojazd (jeśli jest na liście), inaczej pierwszy / wszystkie
  useEffect(() => {
    if (selectedVehicle !== null) {
      if (
        selectedVehicle !== VEHICLE_ALL &&
        !vehicles.some((v) => sameVehicle(v, selectedVehicle))
      ) {
        setSelectedVehicle(vehicles[0] ?? VEHICLE_ALL);
      }
      return;
    }
    const last = fuelingsApi.lastVehicleRegistration.trim();
    if (last && vehicles.some((v) => sameVehicle(v, last))) {
      setSelectedVehicle(vehicles.find((v) => sameVehicle(v, last)) ?? last);
    } else {
      setSelectedVehicle(vehicles[0] ?? VEHICLE_ALL);
    }
  }, [vehicles, fuelingsApi.lastVehicleRegistration, selectedVehicle]);

  const activeVehicle = selectedVehicle ?? VEHICLE_ALL;

  const odometerKm = draft ? parseNumber(draft.odometerKm) : null;
  const liters = draft ? parseNumber(draft.liters) : null;
  const previous = draft
    ? findPreviousFueling(fuelingsApi.fuelings, {
        id: editingId ?? undefined,
        vehicleRegistration: draft.vehicleRegistration,
        date: draft.date,
        odometerKm,
      })
    : null;
  const consumption = calcConsumptionPer100km(liters, odometerKm, previous?.odometerKm ?? null);

  const statsRange = useMemo(() => {
    if (statsPreset === 'all') return undefined;
    if (statsPreset === 'week') {
      const r = weekRange(today);
      return { from: r.from, to: r.to };
    }
    if (statsPreset === 'month') {
      const r = monthRange(today);
      return { from: r.from, to: r.to };
    }
    return { from: statsFrom.trim(), to: statsTo.trim() };
  }, [statsPreset, statsFrom, statsTo, today]);

  const stats = useMemo(
    () =>
      computeFuelingStats(
        fuelingsApi.fuelings,
        activeVehicle || undefined,
        statsRange,
      ),
    [fuelingsApi.fuelings, activeVehicle, statsRange],
  );

  const listedFuelings = useMemo(() => {
    if (!activeVehicle) return fuelingsApi.fuelings;
    return fuelingsApi.fuelings.filter((f) => sameVehicle(f.vehicleRegistration, activeVehicle));
  }, [fuelingsApi.fuelings, activeVehicle]);

  const statsPeriodLabel = useMemo(() => {
    const vehiclePart = activeVehicle ? activeVehicle : 'wszystkie pojazdy';
    if (!statsRange?.from || !statsRange?.to) return `Okres: wszystkie · ${vehiclePart}`;
    return `${formatDatePL(statsRange.from)} – ${formatDatePL(statsRange.to)} · ${vehiclePart}`;
  }, [statsRange, activeVehicle]);

  const openNew = async () => {
    const entry = await fuelingsApi.createFueling(
      todayIsoDate(),
      activeVehicle || undefined,
    );
    setEditingId(entry.id);
  };

  const closeForm = () => {
    setEditingId(null);
    setDraft(null);
  };

  useEffect(() => {
    if (Platform.OS !== 'android' || !editingId) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeForm();
      return true;
    });
    return () => sub.remove();
  }, [editingId]);

  const saveForm = async () => {
    if (!editingId || !draft) return;
    setSaving(true);
    try {
      await fuelingsApi.updateFueling(editingId, {
        date: draft.date.trim() || todayIsoDate(),
        vehicleRegistration: draft.vehicleRegistration.trim(),
        odometerKm: parseNumber(draft.odometerKm),
        liters: parseNumber(draft.liters),
        place: draft.place,
        note: draft.note.trim(),
      });
      closeForm();
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    if (!editingId) return;
    Alert.alert('Usuń tankowanie', 'Czy na pewno usunąć ten wpis?', [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await fuelingsApi.removeFueling(editingId);
            closeForm();
          })();
        },
      },
    ]);
  };

  const onGps = async () => {
    if (!draft) return;
    setGpsBusy(true);
    try {
      const place = await capturePlace();
      if (place) setDraft({ ...draft, place });
    } finally {
      setGpsBusy(false);
    }
  };

  const applyPreset = (preset: StatsPreset) => {
    setStatsPreset(preset);
    if (preset === 'week') {
      const r = weekRange(today);
      setStatsFrom(r.from);
      setStatsTo(r.to);
    } else if (preset === 'month') {
      const r = monthRange(today);
      setStatsFrom(r.from);
      setStatsTo(r.to);
    }
  };

  const confirmDeleteVehicle = (reg: string) => {
    const count = fuelingsApi.fuelings.filter((f) =>
      sameVehicle(f.vehicleRegistration, reg),
    ).length;
    Alert.alert(
      'Usuń pojazd',
      `Usunąć samochód ${reg} i wszystkie jego tankowania (${count})? Tej operacji nie da się cofnąć.`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Usuń',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const editingThisVehicle = Boolean(
                editingId &&
                  fuelingsApi.fuelings.some(
                    (f) =>
                      f.id === editingId && sameVehicle(f.vehicleRegistration, reg),
                  ),
              );
              await fuelingsApi.removeVehicle(reg);
              setSelectedVehicle(VEHICLE_ALL);
              if (editingThisVehicle) closeForm();
            })();
          },
        },
      ],
    );
  };

  const handleExportPdf = (scope: FuelingsPdfScope) => {
    setExporting(true);
    void (async () => {
      try {
        await exportFuelingsPdf(
          fuelingsApi.fuelings,
          scope,
          pdfDay.trim() || today,
          pdfFrom,
          pdfTo,
        );
      } catch (error) {
        Alert.alert(
          'PDF',
          error instanceof Error ? error.message : 'Nie udało się wygenerować PDF.',
        );
      } finally {
        setExporting(false);
      }
    })();
  };

  if (!fuelingsApi.ready) {
    return (
      <View style={[styles.wrap, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (draft && editingId) {
    return (
      <View style={styles.wrap}>
        <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.backRow}>
            <TouchableOpacity style={styles.backBtn} onPress={closeForm}>
              <Text style={styles.backBtnText}>← Lista tankowań</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.formTitle}>Tankowanie</Text>

          {consumption ? (
            <View style={styles.consumptionBox}>
              <Text style={styles.consumptionTitle}>Zużycie (auto)</Text>
              <Text style={styles.consumptionValue}>{formatLPer100(consumption.lPer100)}</Text>
              <Text style={styles.consumptionHint}>
                {liters?.toLocaleString('pl-PL')} L / {consumption.kmDriven.toLocaleString('pl-PL')}{' '}
                km od poprzedniego tankowania
                {previous ? ` (licznik ${previous.odometerKm?.toLocaleString('pl-PL')})` : ''}
              </Text>
            </View>
          ) : (
            <View style={styles.consumptionWarn}>
              <Text style={styles.consumptionWarnText}>
                L/100 km pojawi się po wpisaniu litrów i licznika oraz gdy istnieje wcześniejsze
                tankowanie tej samej rejestracji z niższym przebiegiem.
              </Text>
            </View>
          )}

          <View style={[styles.formGroup, { marginTop: 14 }]}>
            <Text style={styles.label}>Data (RRRR-MM-DD)</Text>
            <TextInput
              style={styles.input}
              value={draft.date}
              onChangeText={(date) => setDraft({ ...draft, date })}
              placeholder="2026-08-04"
              placeholderTextColor={colors.placeholder}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Nr rejestracyjny ciężarówki</Text>
            <Text style={styles.hint}>Zapamiętywany przy kolejnych tankowaniach.</Text>
            <TextInput
              style={styles.input}
              value={draft.vehicleRegistration}
              onChangeText={(vehicleRegistration) => setDraft({ ...draft, vehicleRegistration })}
              placeholder="np. HEI DA 1234"
              placeholderTextColor={colors.placeholder}
              autoCapitalize="characters"
            />
          </View>

          <View style={styles.row}>
            <View style={[styles.formGroup, styles.half]}>
              <Text style={styles.label}>Licznik km</Text>
              <TextInput
                style={styles.input}
                value={draft.odometerKm}
                onChangeText={(odometerKmText) => setDraft({ ...draft, odometerKm: odometerKmText })}
                placeholder="np. 452780"
                placeholderTextColor={colors.placeholder}
                keyboardType="numeric"
              />
            </View>
            <View style={[styles.formGroup, styles.half]}>
              <Text style={styles.label}>Litry</Text>
              <TextInput
                style={styles.input}
                value={draft.liters}
                onChangeText={(litersText) => setDraft({ ...draft, liters: litersText })}
                placeholder="np. 280"
                placeholderTextColor={colors.placeholder}
                keyboardType="numeric"
              />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Stacja / lokalizacja</Text>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Adres / nazwa stacji</Text>
            <TextInput
              style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
              multiline
              value={draft.place.address}
              onChangeText={(address) =>
                setDraft({ ...draft, place: { ...draft.place, address } })
              }
              placeholder="Nazwa stacji lub adres"
              placeholderTextColor={colors.placeholder}
            />
          </View>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Kraj</Text>
            <TextInput
              style={styles.input}
              value={draft.place.country}
              onChangeText={(country) =>
                setDraft({ ...draft, place: { ...draft.place, country } })
              }
              placeholder="np. Niemcy"
              placeholderTextColor={colors.placeholder}
            />
          </View>
          <View style={styles.gpsRow}>
            <TouchableOpacity
              style={[styles.gpsBtn, gpsBusy && { opacity: 0.6 }]}
              onPress={() => void onGps()}
              disabled={gpsBusy}>
              {gpsBusy ? (
                <ActivityIndicator size="small" color={colors.placeholder} />
              ) : (
                <Text style={styles.gpsBtnText}>Pobierz GPS</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() =>
                setDraft({
                  ...draft,
                  place: { address: draft.place.address, country: draft.place.country },
                })
              }>
              <Text style={styles.clearBtnText}>Wyczyść GPS</Text>
            </TouchableOpacity>
          </View>
          {typeof draft.place.latitude === 'number' && typeof draft.place.longitude === 'number' ? (
            <Text style={styles.coordText}>
              GPS: {draft.place.latitude.toFixed(5)}, {draft.place.longitude.toFixed(5)}
            </Text>
          ) : null}

          <View style={[styles.formGroup, { marginTop: 12 }]}>
            <Text style={styles.label}>Notatka (opcjonalnie)</Text>
            <TextInput
              style={[styles.input, { minHeight: 56, textAlignVertical: 'top' }]}
              multiline
              value={draft.note}
              onChangeText={(note) => setDraft({ ...draft, note })}
              placeholder="Uwagi…"
              placeholderTextColor={colors.placeholder}
            />
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={closeForm}>
              <Text style={styles.cancelBtnText}>Anuluj</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
              onPress={() => void saveForm()}
              disabled={saving}>
              <Text style={styles.saveBtnText}>{saving ? 'Zapis…' : 'Zapisz'}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.deleteBtn} onPress={confirmDelete}>
            <Text style={styles.deleteBtnText}>Usuń tankowanie</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  const topPanelMaxHeight = Math.round(windowHeight * 0.25);
  const vehicleLabel = activeVehicle || 'Wszystkie pojazdy';

  return (
    <View style={styles.wrap}>
      <View style={[styles.topPanel, { maxHeight: topPanelMaxHeight }]}>
        <ScrollView
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.topPanelContent}>
          <View style={styles.topTitleRow}>
            <Text style={styles.title}>Tankowanie</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void openNew()}>
              <Text style={styles.primaryBtnText}>+ Nowe</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.vehicleSectionLabel}>Samochód</Text>
          <View style={styles.vehicleSelectRow}>
            <TouchableOpacity
              style={styles.vehicleSelect}
              onPress={() => setVehicleMenuOpen(true)}
              accessibilityRole="button">
              <Text style={styles.vehicleSelectText} numberOfLines={1}>
                {vehicleLabel}
              </Text>
              <Text style={styles.vehicleSelectChevron}>▾</Text>
            </TouchableOpacity>
            {activeVehicle ? (
              <TouchableOpacity
                style={styles.vehicleDeleteBtn}
                onPress={() => confirmDeleteVehicle(activeVehicle)}>
                <Text style={styles.vehicleDeleteBtnText}>Usuń</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.periodRow}>
            {(
              [
                ['all', 'Wszystkie'],
                ['week', 'Tydzień'],
                ['month', 'Miesiąc'],
                ['custom', 'Okres'],
              ] as const
            ).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[styles.periodChip, statsPreset === key && styles.periodChipActive]}
                onPress={() => applyPreset(key)}>
                <Text
                  style={[
                    styles.periodChipText,
                    statsPreset === key && styles.periodChipTextActive,
                  ]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {statsPreset === 'custom' ? (
            <View style={styles.periodInputs}>
              <View style={styles.periodField}>
                <Text style={styles.periodLabel}>Od</Text>
                <TextInput
                  style={styles.periodInput}
                  value={statsFrom}
                  onChangeText={setStatsFrom}
                  placeholder="RRRR-MM-DD"
                  placeholderTextColor={colors.placeholder}
                />
              </View>
              <View style={styles.periodField}>
                <Text style={styles.periodLabel}>Do</Text>
                <TextInput
                  style={styles.periodInput}
                  value={statsTo}
                  onChangeText={setStatsTo}
                  placeholder="RRRR-MM-DD"
                  placeholderTextColor={colors.placeholder}
                />
              </View>
            </View>
          ) : null}

          <Text style={styles.periodHint} numberOfLines={1}>
            {statsPeriodLabel}
          </Text>

          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Tankowania</Text>
              <Text style={styles.summaryValue}>{stats.count}</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Suma litrów</Text>
              <Text style={styles.summaryValue}>
                {stats.totalLiters > 0 ? stats.totalLiters.toLocaleString('pl-PL') : '—'}
              </Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Śr. L/100</Text>
              <Text style={styles.summaryValue}>
                {stats.avgLPer100 != null
                  ? stats.avgLPer100.toLocaleString('pl-PL', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 2,
                    })
                  : '—'}
              </Text>
            </View>
          </View>
        </ScrollView>
      </View>

      <Modal
        visible={vehicleMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setVehicleMenuOpen(false)}>
        <View style={styles.vehicleModalBackdrop}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setVehicleMenuOpen(false)} />
          <View style={styles.vehicleModalCard}>
            <Text style={styles.vehicleModalTitle}>Wybierz samochód</Text>
            <ScrollView style={styles.vehicleModalList} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={[
                  styles.vehicleModalItem,
                  activeVehicle === VEHICLE_ALL && styles.vehicleModalItemActive,
                ]}
                onPress={() => {
                  setSelectedVehicle(VEHICLE_ALL);
                  setVehicleMenuOpen(false);
                }}>
                <Text
                  style={[
                    styles.vehicleModalItemText,
                    activeVehicle === VEHICLE_ALL && styles.vehicleModalItemTextActive,
                  ]}>
                  Wszystkie pojazdy
                </Text>
              </TouchableOpacity>
              {vehicles.map((reg) => {
                const active = sameVehicle(reg, activeVehicle);
                return (
                  <TouchableOpacity
                    key={reg.toUpperCase()}
                    style={[styles.vehicleModalItem, active && styles.vehicleModalItemActive]}
                    onPress={() => {
                      setSelectedVehicle(reg);
                      setVehicleMenuOpen(false);
                    }}>
                    <Text
                      style={[
                        styles.vehicleModalItemText,
                        active && styles.vehicleModalItemTextActive,
                      ]}>
                      {reg}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              style={styles.vehicleModalClose}
              onPress={() => setVehicleMenuOpen(false)}>
              <Text style={styles.vehicleModalCloseText}>Zamknij</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ScrollView
        style={styles.historyScroll}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.statsHeading}>
          Historia
          {activeVehicle ? ` · ${activeVehicle}` : ''}
        </Text>
        {fuelingsApi.fuelings.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Brak tankowań</Text>
            <Text style={styles.emptyText}>
              Dodaj pierwsze tankowanie — rejestracja, licznik, litry i stacja. Od drugiego wpisu
              zobaczysz L/100 km.
            </Text>
          </View>
        ) : listedFuelings.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Brak wpisów dla tego samochodu</Text>
            <Text style={styles.emptyText}>
              Wybierz inny numer rejestracyjny albo „Wszystkie”.
            </Text>
          </View>
        ) : (
          listedFuelings.map((entry) => {
            const prev = findPreviousFueling(fuelingsApi.fuelings, entry);
            const cons = calcConsumptionPer100km(
              entry.liters,
              entry.odometerKm,
              prev?.odometerKm ?? null,
            );
            const expanded = expandedId === entry.id;
            return (
              <View key={entry.id} style={styles.dayCard}>
                <View style={styles.dayCardHeader}>
                  <Text style={styles.dayDate}>{formatDatePL(entry.date)}</Text>
                  <Text style={styles.dayDriving}>
                    {entry.liters != null ? `${entry.liters.toLocaleString('pl-PL')} L` : '—'}
                  </Text>
                </View>
                {entry.vehicleRegistration ? (
                  <Text style={styles.dayMeta}>Rej.: {entry.vehicleRegistration}</Text>
                ) : null}
                <Text style={styles.dayMeta}>
                  Km: {entry.odometerKm != null ? entry.odometerKm.toLocaleString('pl-PL') : '—'}
                  {cons ? ` · ${formatLPer100(cons.lPer100)}` : ''}
                </Text>
                <Text style={styles.dayMeta} numberOfLines={expanded ? undefined : 1}>
                  {entry.place.address || 'Bez lokalizacji stacji'}
                  {entry.place.country ? ` · ${entry.place.country}` : ''}
                </Text>

                <View style={styles.historyActions}>
                  <TouchableOpacity
                    style={[styles.historyBtn, styles.historyBtnExpand]}
                    onPress={() => setExpandedId((prevId) => (prevId === entry.id ? null : entry.id))}>
                    <Text style={styles.historyBtnText}>{expanded ? 'Zwiń' : 'Rozwiń'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.historyBtn, styles.historyBtnEdit]}
                    onPress={() => setEditingId(entry.id)}>
                    <Text style={styles.historyBtnTextEdit}>Edytuj</Text>
                  </TouchableOpacity>
                </View>

                {expanded ? (
                  <View style={styles.historyDetail}>
                    {typeof entry.place.latitude === 'number' &&
                    typeof entry.place.longitude === 'number' ? (
                      <Text style={styles.historyDetailLine}>
                        GPS: {entry.place.latitude.toFixed(5)}, {entry.place.longitude.toFixed(5)}
                      </Text>
                    ) : null}
                    {entry.note?.trim() ? (
                      <Text style={styles.historyDetailLine}>Notatka: {entry.note.trim()}</Text>
                    ) : (
                      <Text style={styles.historyDetailLine}>Brak notatki</Text>
                    )}
                    {cons ? (
                      <Text style={styles.historyDetailLine}>
                        Od poprzedniego: {cons.kmDriven.toLocaleString('pl-PL')} km
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        <View style={styles.pdfCard}>
          <Text style={styles.pdfTitle}>PDF tankowań</Text>
          <Text style={styles.pdfHint}>
            Wybierz dzień lub okres i wygeneruj raport (udostępnianie / zapis).
          </Text>
          <View style={styles.periodInputs}>
            <View style={styles.periodField}>
              <Text style={styles.periodLabel}>Dzień</Text>
              <TextInput
                style={styles.periodInput}
                value={pdfDay}
                onChangeText={setPdfDay}
                placeholder="RRRR-MM-DD"
                placeholderTextColor={colors.placeholder}
              />
            </View>
            <View style={styles.periodField}>
              <Text style={styles.periodLabel}>Od (okres)</Text>
              <TextInput
                style={styles.periodInput}
                value={pdfFrom}
                onChangeText={setPdfFrom}
                placeholder="RRRR-MM-DD"
                placeholderTextColor={colors.placeholder}
              />
            </View>
            <View style={styles.periodField}>
              <Text style={styles.periodLabel}>Do (okres)</Text>
              <TextInput
                style={styles.periodInput}
                value={pdfTo}
                onChangeText={setPdfTo}
                placeholder="RRRR-MM-DD"
                placeholderTextColor={colors.placeholder}
              />
            </View>
          </View>
          <View style={styles.pdfRow}>
            {(
              [
                ['day', 'Dzień'],
                ['week', 'Tydzień'],
                ['month', 'Miesiąc'],
                ['custom', 'Okres'],
                ['all', 'Wszystkie'],
              ] as const
            ).map(([scope, label]) => (
              <TouchableOpacity
                key={scope}
                style={[styles.pdfBtn, exporting && styles.pdfBtnDisabled]}
                disabled={exporting}
                onPress={() => handleExportPdf(scope)}>
                <Text style={styles.pdfBtnText}>{exporting ? '…' : label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
