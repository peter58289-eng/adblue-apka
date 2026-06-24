import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { LoadingCard } from './components/LoadingCard';
import { UnloadingCard } from './components/UnloadingCard';
import { useTours } from './hooks/use-tours';
import { DEFAULT_VEHICLE_REG_PREFIX, formatDatePL, formatDateTimePL, formatTimePL, LoadingInfo, Tour, UnloadingOrder } from './types/tour';
import { getSortedUnloadings, calcTotalAvailableRaw, hasTankLitersOverride, isPrimaryLoadingSlot } from './utils/tour-calc';
import { extractOrderFromPhoto, isExtractedOrderComplete } from './utils/extract-order';
import { exportTourPdf } from './utils/tour-pdf';

type Screen = 'active' | 'next' | 'archive' | 'archive-detail';

function parsePlannedInput(text: string): number {
  return parseFloat(text.replace(',', '.').replace(/\s/g, '')) || 0;
}

function TankEditIconButton({
  onPress,
  variant,
  inline,
}: {
  onPress: () => void;
  variant: 'onDark' | 'onLight';
  inline?: boolean;
}) {
  const isLight = variant === 'onLight';
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={6}
      accessibilityLabel="Koryguj ilość w zbiorniku"
      style={[
        styles.tankEditIconBtn,
        isLight ? styles.tankEditIconBtnLight : styles.tankEditIconBtnDark,
        inline && styles.tankEditIconBtnInline,
      ]}>
      <Text
        style={[
          styles.tankEditIconGlyph,
          isLight ? styles.tankEditIconGlyphLight : styles.tankEditIconGlyphDark,
        ]}>
        ✎
      </Text>
    </TouchableOpacity>
  );
}

function getPrimaryLoadingDateTime(tour: Tour): string {
  if (tour.loadings.length === 0) return tour.startedAt;
  const sorted = [...tour.loadings].sort((a, b) => a.dateTime.localeCompare(b.dateTime));
  return sorted[0].dateTime;
}

function getLoadingNumbersLabel(tour: Tour): string {
  const numbers = tour.loadings.map((l) => l.loadingNumber?.trim()).filter(Boolean);
  return numbers.length > 0 ? numbers.join(', ') : '—';
}

function StatusHeader({
  tour,
  tankLiters,
  plannedUnloadings,
  totalUnloaded,
  remainingLiters,
  onEditTankLiters,
  tankCorrected,
}: {
  tour: Tour;
  tankLiters: number;
  plannedUnloadings: number;
  totalUnloaded: number;
  remainingLiters: number;
  onEditTankLiters?: () => void;
  tankCorrected?: boolean;
}) {
  const loadingAt = getPrimaryLoadingDateTime(tour);
  const loadingNumbers = getLoadingNumbersLabel(tour);

  return (
    <View style={styles.statusBar}>
      <Text style={styles.statusTitle}>Tura #{tour.tourNumber}</Text>
      <Text style={styles.statusMeta}>
        {formatDatePL(loadingAt)} · {formatTimePL(loadingAt)}
        {loadingNumbers !== '—' ? ` · Nr ${loadingNumbers}` : ''}
      </Text>

      <View style={styles.statusStatsRow}>
        <View style={styles.statusStatItem}>
          <View style={styles.statusStatLabelRow}>
            <Text style={styles.statusStatLabel}>Zbiornik</Text>
            {onEditTankLiters && (
              <TankEditIconButton onPress={onEditTankLiters} variant="onLight" inline />
            )}
          </View>
          <Text style={styles.statusStatValue} numberOfLines={1} adjustsFontSizeToFit>
            {tankLiters.toLocaleString('pl-PL')} L{tankCorrected ? '*' : ''}
          </Text>
        </View>
        <View style={styles.statusStatItem}>
          <Text style={styles.statusStatLabel}>Plan</Text>
          <Text style={[styles.statusStatValue, styles.statusStatValuePlan]} numberOfLines={1} adjustsFontSizeToFit>
            {plannedUnloadings.toLocaleString('pl-PL')} L
          </Text>
        </View>
        <View style={styles.statusStatItem}>
          <Text style={styles.statusStatLabel}>Rozł.</Text>
          <Text style={styles.statusStatValue} numberOfLines={1} adjustsFontSizeToFit>
            {totalUnloaded.toLocaleString('pl-PL')} L
          </Text>
        </View>
        <View style={[styles.statusStatItem, styles.statusStatItemHighlight]}>
          <Text style={styles.statusStatLabel}>Zostało</Text>
          <Text
            style={[
              styles.statusStatValue,
              styles.statusStatValueRemaining,
              { color: remainingLiters < 1000 ? '#c62828' : '#1b7a3d' },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit>
            {remainingLiters.toLocaleString('pl-PL')} L
          </Text>
        </View>
      </View>
    </View>
  );
}

function PreparedTourBanner({
  tour,
  tankLiters,
  plannedUnloadings,
  onCancel,
  onEditTankLiters,
  tankCorrected,
}: {
  tour: Tour;
  tankLiters: number;
  plannedUnloadings: number;
  onCancel: () => void;
  onEditTankLiters?: () => void;
  tankCorrected?: boolean;
}) {
  const loadingAt = getPrimaryLoadingDateTime(tour);
  return (
    <View style={styles.preparedBanner}>
      <View style={styles.preparedBannerTop}>
        <View style={styles.preparedBannerTitleBlock}>
          <Text style={styles.preparedBannerTitle}>Tura #{tour.tourNumber} · Przygotowana</Text>
          <Text style={styles.preparedBannerMeta}>
            {formatDatePL(loadingAt)} · {formatTimePL(loadingAt)}
          </Text>
        </View>
        <TouchableOpacity onPress={onCancel} hitSlop={8}>
          <Text style={styles.preparedCancelLink}>Anuluj</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.preparedBannerStats}>
        <View style={styles.preparedStat}>
          <View style={styles.statusStatLabelRow}>
            <Text style={styles.preparedStatLabel}>Zbiornik</Text>
            {onEditTankLiters && (
              <TankEditIconButton onPress={onEditTankLiters} variant="onLight" inline />
            )}
          </View>
          <Text style={styles.preparedStatValue}>
            {tankLiters.toLocaleString('pl-PL')} L{tankCorrected ? '*' : ''}
          </Text>
        </View>
        <View style={styles.preparedStat}>
          <Text style={styles.preparedStatLabel}>Plan</Text>
          <Text style={styles.preparedStatValue}>{plannedUnloadings.toLocaleString('pl-PL')} L</Text>
        </View>
        <View style={styles.preparedStat}>
          <Text style={styles.preparedStatLabel}>Zleceń</Text>
          <Text style={styles.preparedStatValue}>{tour.unloadings.length}</Text>
        </View>
      </View>
    </View>
  );
}

function PreparedTourPicker({
  preparedTours,
  selectedId,
  onSelect,
}: {
  preparedTours: Tour[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (preparedTours.length <= 1) return null;

  return (
    <View style={styles.preparedPicker}>
      {preparedTours.map((t) => (
        <TouchableOpacity
          key={t.id}
          style={[styles.preparedPickerChip, selectedId === t.id && styles.preparedPickerChipActive]}
          onPress={() => onSelect(t.id)}>
          <Text
            style={[
              styles.preparedPickerChipText,
              selectedId === t.id && styles.preparedPickerChipTextActive,
            ]}>
            Tura #{t.tourNumber}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function App() {
  const tours = useTours();
  const [screen, setScreen] = useState<Screen>('active');
  const [detailTourId, setDetailTourId] = useState<string | null>(null);

  const [showStartModal, setShowStartModal] = useState(false);

  const [editingLoadingId, setEditingLoadingId] = useState<string | null>(null);
  const [loadingNumber, setLoadingNumber] = useState('');
  const [loadingDateTime, setLoadingDateTime] = useState(new Date());
  const [loadingLocation, setLoadingLocation] = useState('');
  const [loadingLiters, setLoadingLiters] = useState('');
  const [loadingCarryOver, setLoadingCarryOver] = useState('0');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showLoadingForm, setShowLoadingForm] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [ocrProcessing, setOcrProcessing] = useState(false);
  const [scanModalVisible, setScanModalVisible] = useState(false);
  const [editingUnloadingId, setEditingUnloadingId] = useState<string | null>(null);
  const [scanAddress, setScanAddress] = useState('');
  const [scanPlanned, setScanPlanned] = useState('');
  const [scanPlannedError, setScanPlannedError] = useState(false);
  const [focusPlannedOnOpen, setFocusPlannedOnOpen] = useState(false);
  const [exportingPdfTourId, setExportingPdfTourId] = useState<string | null>(null);
  const [pdfExportStatus, setPdfExportStatus] = useState<string | null>(null);
  const [tankEditModalVisible, setTankEditModalVisible] = useState(false);
  const [tankEditInput, setTankEditInput] = useState('');

  const [tractorReg, setTractorReg] = useState(DEFAULT_VEHICLE_REG_PREFIX);
  const [trailerReg, setTrailerReg] = useState(DEFAULT_VEHICLE_REG_PREFIX);

  const { activeTour, workingTour, preparedTours, workingTourId, setWorkingTourId } = tours;

  useEffect(() => {
    if (screen === 'active' && activeTour && workingTourId !== activeTour.id) {
      setWorkingTourId(activeTour.id);
    } else if (screen === 'next' && preparedTours.length > 0) {
      const selected = preparedTours.find((t) => t.id === workingTourId);
      if (!selected) setWorkingTourId(preparedTours[0].id);
    }
  }, [screen, activeTour?.id, preparedTours, workingTourId, setWorkingTourId]);

  useEffect(() => {
    if (!workingTour) return;
    setTractorReg(workingTour.tractorRegistration || DEFAULT_VEHICLE_REG_PREFIX);
    setTrailerReg(workingTour.trailerRegistration || DEFAULT_VEHICLE_REG_PREFIX);
  }, [
    workingTour?.id,
    workingTour?.tractorRegistration,
    workingTour?.trailerRegistration,
  ]);

  const openStartTourModal = () => {
    setShowStartModal(true);
  };

  const handleStartTour = async () => {
    await tours.startTour(0);
    setShowStartModal(false);
    resetLoadingForm();
    setShowLoadingForm(false);
  };

  const saveVehicleRegs = async (tractor: string, trailer: string) => {
    await tours.setTourVehicle(tractor, trailer);
  };

  const openTankEditModal = () => {
    if (!workingTour) return;
    setTankEditInput(String(tours.totalAvailable));
    setTankEditModalVisible(true);
  };

  const handleSaveTankEdit = async () => {
    const liters = parsePlannedInput(tankEditInput);
    if (!liters || liters <= 0) {
      Alert.alert('Błąd', 'Wpisz poprawną ilość litrów.');
      return;
    }
    await tours.setTourTankLiters(liters);
    setTankEditModalVisible(false);
  };

  const handleResetTankEdit = async () => {
    await tours.setTourTankLiters(null);
    setTankEditModalVisible(false);
  };

  const tankCorrected = workingTour ? hasTankLitersOverride(workingTour) : false;
  const tankEditCalculated = workingTour ? calcTotalAvailableRaw(workingTour) : 0;

  const handleCompleteTour = () => {
    const nextPrepared = preparedTours[0];
    const message = nextPrepared
      ? `Pozostało ${tours.activeRemainingLiters.toLocaleString('pl-PL')} L. Po zakończeniu aktywuje się przygotowana Tura #${nextPrepared.tourNumber}.`
      : `Pozostało ${tours.activeRemainingLiters.toLocaleString('pl-PL')} L — zostanie zapamiętane na następną turę.`;

    Alert.alert('Zakończyć turę i zapisać w archiwum?', message, [
      { text: 'Nie', style: 'cancel' },
      {
        text: 'Zakończ turę',
        onPress: () => {
          void (async () => {
            await tours.completeTour();
            setShowLoadingForm(false);
            resetLoadingForm();
            setScreen('active');
          })();
        },
      },
    ]);
  };

  const handlePrepareTour = () => {
    Alert.alert(
      'Dodać kolejną turę?',
      'Utworzysz turę do przygotowania zleceń. Możesz ją w każdej chwili anulować.',
      [
        { text: 'Nie', style: 'cancel' },
        {
          text: 'Dodaj kolejną turę',
          onPress: () => {
            void (async () => {
              await tours.prepareTour();
              resetLoadingForm();
              setShowLoadingForm(false);
              setScreen('next');
            })();
          },
        },
      ],
    );
  };

  const confirmCancelTour = (onConfirm: () => void) => {
    if (!workingTour) return;
    Alert.alert(
      'Anulować dodawanie tury?',
      `Tura #${workingTour.tourNumber} i wszystkie wprowadzone dane zostaną usunięte.`,
      [
        { text: 'Nie', style: 'cancel' },
        { text: 'Anuluj turę', style: 'destructive', onPress: onConfirm },
      ],
    );
  };

  const handleRemovePreparedTour = () => {
    if (!workingTour || screen !== 'next') return;
    confirmCancelTour(() => {
      void (async () => {
        if (editingLoadingId) {
          resetLoadingForm();
          setShowLoadingForm(false);
        }
            await tours.removePreparedTour(workingTour.id);
            if (preparedTours.length <= 1) {
              setScreen('active');
              if (activeTour) setWorkingTourId(activeTour.id);
            }
      })();
    });
  };

  const canCancelActiveTour =
    screen === 'active' &&
    !!activeTour &&
    !!workingTour &&
    workingTour.id === activeTour.id &&
    tours.totalUnloaded === 0;

  const handleCancelActiveTour = () => {
    if (!workingTour || !canCancelActiveTour) return;
    confirmCancelTour(() => {
      void (async () => {
        resetLoadingForm();
        setShowLoadingForm(false);
        await tours.cancelActiveTour(workingTour.id);
      })();
    });
  };

  const handleDeleteArchivedTour = (tour: Tour) => {
    Alert.alert(
      'Usunąć turę z archiwum?',
      `Tura #${tour.tourNumber} · ${formatDatePL(tour.startedAt)} zostanie trwale usunięta.`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Usuń',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await tours.removeArchivedTour(tour.id);
              if (detailTourId === tour.id) {
                setDetailTourId(null);
                setScreen('archive');
              }
            })();
          },
        },
      ],
    );
  };

  const handleSelectPreparedTour = (tourId: string) => {
    tours.setWorkingTourId(tourId);
    resetLoadingForm();
    setShowLoadingForm(false);
  };

  const goActiveScreen = () => {
    setScreen('active');
    setDetailTourId(null);
    if (activeTour) setWorkingTourId(activeTour.id);
  };

  const goNextScreen = () => {
    setScreen('next');
    setDetailTourId(null);
    if (preparedTours[0]) setWorkingTourId(preparedTours[0].id);
  };

  const resetLoadingForm = () => {
    setEditingLoadingId(null);
    setLoadingDateTime(new Date());
    setLoadingLocation('');
    setLoadingLiters('');
    setLoadingNumber('');
    setLoadingCarryOver('0');
  };

  const prefillCarryOverForPrimary = () => {
    if (!workingTour) return;
    const carry =
      workingTour.carryOverLiters > 0 ? workingTour.carryOverLiters : tours.suggestedCarryOver;
    setLoadingCarryOver(carry > 0 ? String(carry) : '0');
  };

  const toggleLoadingSection = () => {
    if (showLoadingForm) {
      resetLoadingForm();
      setShowLoadingForm(false);
      return;
    }
    resetLoadingForm();
    if (workingTour && isPrimaryLoadingSlot(workingTour, null)) {
      prefillCarryOverForPrimary();
    }
    setShowLoadingForm(true);
  };

  const handleEditLoading = (loading: LoadingInfo) => {
    setEditingLoadingId(loading.id);
    setLoadingNumber(loading.loadingNumber);
    setLoadingDateTime(new Date(loading.dateTime));
    setLoadingLocation(loading.location);
    setLoadingLiters(String(loading.liters));
    if (workingTour && isPrimaryLoadingSlot(workingTour, loading.id)) {
      setLoadingCarryOver(String(workingTour.carryOverLiters));
    } else {
      setLoadingCarryOver('0');
    }
    setShowLoadingForm(true);
  };

  const handleCancelLoadingEdit = () => {
    resetLoadingForm();
    setShowLoadingForm(false);
  };

  const handleRemoveLoading = (loading: LoadingInfo) => {
    const label = loading.loadingNumber
      ? `nr ${loading.loadingNumber}`
      : formatDateTimePL(loading.dateTime);
    Alert.alert('Usuń załadunek', `Czy na pewno usunąć załadunek ${label}?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            if (editingLoadingId === loading.id) {
              resetLoadingForm();
              setShowLoadingForm(false);
            }
            await tours.removeLoading(loading.id);
          })();
        },
      },
    ]);
  };

  const handleSaveLoading = async () => {
    if (!workingTour) return;

    const liters = parseFloat(loadingLiters.replace(',', '.'));
    if (!loadingNumber.trim()) {
      Alert.alert('Błąd', 'Podaj nr załadunku.');
      return;
    }
    if (!loadingLocation.trim() || !liters || liters <= 0) {
      Alert.alert('Błąd', 'Podaj miejsce załadunku i ilość litrów.');
      return;
    }

    if (isPrimaryLoadingSlot(workingTour, editingLoadingId)) {
      const carry = parseFloat(loadingCarryOver.replace(',', '.')) || 0;
      await tours.setTourCarryOver(carry);
    }

    if (editingLoadingId) {
      await tours.updateLoading(editingLoadingId, {
        loadingNumber: loadingNumber.trim(),
        dateTime: loadingDateTime.toISOString(),
        location: loadingLocation.trim(),
        liters,
      });
    } else {
      await tours.addLoading({
        loadingNumber: loadingNumber.trim(),
        dateTime: loadingDateTime.toISOString(),
        location: loadingLocation.trim(),
        liters,
      });
    }

    resetLoadingForm();
    setShowLoadingForm(false);
  };

  const showScanModal = (address: string, plannedLiters: number, focusPlanned = false) => {
    setEditingUnloadingId(null);
    setScanAddress(address);
    setScanPlanned(plannedLiters > 0 ? String(plannedLiters) : '');
    setScanPlannedError(false);
    setFocusPlannedOnOpen(focusPlanned || plannedLiters <= 0);
    setScanModalVisible(true);
  };

  const openEditUnloadingModal = (order: UnloadingOrder) => {
    setEditingUnloadingId(order.id);
    setScanAddress(order.address);
    setScanPlanned(String(order.plannedLiters));
    setScanPlannedError(false);
    setFocusPlannedOnOpen(false);
    setScanModalVisible(true);
  };

  const closeScanModal = () => {
    setScanModalVisible(false);
    setEditingUnloadingId(null);
    setScanAddress('');
    setScanPlanned('');
    setScanPlannedError(false);
  };

  const saveScannedOrder = async (address: string, planned: number, scanNext: boolean) => {
    const added = await tours.addUnloading({
      address: address.trim(),
      plannedLiters: planned,
      actualLiters: 0,
      scannedAt: new Date().toISOString(),
    });
    if (!added) {
      Alert.alert('Limit', `Maksymalnie ${tours.maxUnloadings} rozładunków na turę.`);
      return false;
    }
    setScanModalVisible(false);
    setEditingUnloadingId(null);
    setScanAddress('');
    setScanPlanned('');
    if (scanNext && tours.sortedUnloadings.length < tours.maxUnloadings) {
      await openCamera();
    }
    return true;
  };

  const processPhoto = async (uri: string) => {
    setOcrProcessing(true);
    try {
      const extracted = await extractOrderFromPhoto(uri);
      setOcrProcessing(false);
      if (extracted && extracted.address.trim().length >= 5) {
        if (isExtractedOrderComplete(extracted)) {
          Alert.alert(
            'Odczytano ze zdjęcia',
            `${extracted.address}\nPlan: ${extracted.plannedLiters.toLocaleString('pl-PL')} L`,
            [
              {
                text: 'Dodaj i skanuj kolejny',
                onPress: () =>
                  void saveScannedOrder(extracted.address, extracted.plannedLiters, true),
              },
              {
                text: 'Dodaj',
                onPress: () =>
                  void saveScannedOrder(extracted.address, extracted.plannedLiters, false),
              },
              {
                text: 'Edytuj',
                onPress: () => showScanModal(extracted.address, extracted.plannedLiters, false),
              },
            ],
          );
          return;
        }
        showScanModal(extracted.address, extracted.plannedLiters, extracted.plannedLiters <= 0);
        return;
      }
      showScanModal(extracted?.address ?? '', extracted?.plannedLiters ?? 0, true);
    } catch {
      setOcrProcessing(false);
      Alert.alert('Błąd OCR', 'Nie udało się odczytać zdjęcia.');
    }
  };

  const openCamera = async () => {
    if (!workingTour) return false;
    if (!tours.canAddMoreUnloadings) {
      Alert.alert('Limit', `Maksymalnie ${tours.maxUnloadings} rozładunków.`);
      return false;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Brak uprawnień', 'Zezwól na dostęp do aparatu.');
      return false;
    }
    setScanning(true);
    const result = await ImagePicker.launchCameraAsync({ quality: 0.85, allowsEditing: false });
    setScanning(false);
    if (result.canceled || !result.assets[0]) return false;
    await processPhoto(result.assets[0].uri);
    return true;
  };

  const handleConfirmScan = async (scanNext: boolean) => {
    if (!scanAddress.trim()) {
      Alert.alert('Błąd', 'Podaj adres rozładunku.');
      return;
    }
    const planned = parsePlannedInput(scanPlanned);
    if (!planned || planned <= 0) {
      setScanPlannedError(true);
      return;
    }
    setScanPlannedError(false);

    if (editingUnloadingId) {
      await tours.updateUnloading(editingUnloadingId, {
        address: scanAddress.trim(),
        plannedLiters: planned,
      });
      closeScanModal();
      return;
    }

    await saveScannedOrder(scanAddress, planned, scanNext);
  };

  const handleExportPdf = async (tour: Tour) => {
    if (exportingPdfTourId) {
      Alert.alert('PDF', 'Generowanie PDF już trwa. Poczekaj na zakończenie.');
      return;
    }
    setExportingPdfTourId(tour.id);
    setPdfExportStatus('Rozpoczynam…');
    try {
      const result = await exportTourPdf(tour, (message) => setPdfExportStatus(message));
      if (result === 'shared') {
        Alert.alert(
          'PDF',
          Platform.OS === 'android'
            ? 'Wybierz aplikację (np. Zapisz do Dysku, Gmail), aby zapisać lub wysłać PDF.'
            : 'Plik PDF jest gotowy — wybierz aplikację do zapisu lub wysłania.',
        );
      } else {
        Alert.alert(
          'PDF',
          Platform.OS === 'android'
            ? 'Otwarto podgląd wydruku. Wybierz „Zapisz jako PDF” lub drukarkę PDF.'
            : 'Otwarto okno drukowania / zapisu PDF.',
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Nie udało się wygenerować PDF.';
      Alert.alert('Błąd PDF', message);
      console.error('exportTourPdf failed', error);
    } finally {
      setExportingPdfTourId(null);
      setPdfExportStatus(null);
    }
  };

  const handleDateChange = (_e: DateTimePickerEvent, date?: Date) => {
    if (Platform.OS === 'android') setShowDatePicker(false);
    if (date) {
      setLoadingDateTime((prev) => {
        const next = new Date(prev);
        next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
        return next;
      });
    }
  };

  const handleTimeChange = (_e: DateTimePickerEvent, date?: Date) => {
    if (Platform.OS === 'android') setShowTimePicker(false);
    if (date) {
      setLoadingDateTime((prev) => {
        const next = new Date(prev);
        next.setHours(date.getHours(), date.getMinutes());
        return next;
      });
    }
  };

  if (tours.isLoading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#007BFF" />
      </View>
    );
  }

  const busy = scanning || ocrProcessing;
  const canConfirmScan = scanAddress.trim().length >= 3 && parsePlannedInput(scanPlanned) > 0;
  const detailTour = detailTourId ? tours.getTourById(detailTourId) : null;

  const isNextScreen = screen === 'next';
  const showActiveWorkspace = screen === 'active' && !!activeTour;
  const showNextWorkspace = isNextScreen && preparedTours.length > 0 && !!workingTour;
  const showTourWorkspace = showActiveWorkspace || showNextWorkspace;

  return (
    <View style={styles.screen}>
      <View style={styles.topNav}>
        <TouchableOpacity
          style={[styles.navBtn, screen === 'active' && styles.navBtnActive]}
          onPress={goActiveScreen}>
          <Text style={[styles.navBtnText, screen === 'active' && styles.navBtnTextActive]}>
            Aktywna tura
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navBtn, screen === 'next' && styles.navBtnActive]}
          onPress={goNextScreen}>
          <Text style={[styles.navBtnText, screen === 'next' && styles.navBtnTextActive]}>
            Kolejna tura{preparedTours.length > 0 ? ` (${preparedTours.length})` : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navBtn, (screen === 'archive' || screen === 'archive-detail') && styles.navBtnActive]}
          onPress={() => {
            setScreen('archive');
            setDetailTourId(null);
          }}>
          <Text
            style={[
              styles.navBtnText,
              (screen === 'archive' || screen === 'archive-detail') && styles.navBtnTextActive,
            ]}>
            Archiwum ({tours.archivedTours.length})
          </Text>
        </TouchableOpacity>
      </View>

      {showActiveWorkspace && activeTour && (
        <StatusHeader
          tour={activeTour}
          tankLiters={tours.totalAvailable}
          plannedUnloadings={tours.totalPlannedUnloadings}
          totalUnloaded={tours.totalUnloaded}
          remainingLiters={tours.remainingLiters}
          onEditTankLiters={openTankEditModal}
          tankCorrected={tankCorrected}
        />
      )}

      {showNextWorkspace && workingTour && (
        <>
          <PreparedTourPicker
            preparedTours={preparedTours}
            selectedId={workingTour.id}
            onSelect={handleSelectPreparedTour}
          />
          <PreparedTourBanner
            tour={workingTour}
            tankLiters={tours.totalAvailable}
            plannedUnloadings={tours.totalPlannedUnloadings}
            onCancel={handleRemovePreparedTour}
            onEditTankLiters={openTankEditModal}
            tankCorrected={tankCorrected}
          />
        </>
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          {screen === 'active' && !activeTour && preparedTours.length === 0 && (
            <View style={styles.emptyTour}>
              <Text style={styles.emptyTourTitle}>Brak aktywnej tury</Text>
              <Text style={styles.emptyTourText}>
                Rozpocznij nową turę po otrzymaniu zleceń. Możesz doliczyć resztę AdBlue z poprzedniej
                tury.
              </Text>
              {tours.suggestedCarryOver > 0 && (
                <Text style={styles.carryHint}>
                  Z poprzedniej tury zostało: {tours.suggestedCarryOver.toLocaleString('pl-PL')} L
                </Text>
              )}
              <TouchableOpacity style={styles.primaryBtn} onPress={openStartTourModal}>
                <Text style={styles.primaryBtnText}>▶ Rozpocznij nową turę</Text>
              </TouchableOpacity>
            </View>
          )}

          {screen === 'next' && preparedTours.length === 0 && (
            <View style={styles.emptyTour}>
              <Text style={styles.emptyTourTitle}>Brak tury przygotowanej</Text>
              <Text style={styles.emptyTourText}>
                Przygotuj kolejną turę z wyprzedzeniem — zeskanuj zlecenia, zanim skończysz bieżącą
                trasę.
              </Text>
              {activeTour ? (
                <TouchableOpacity style={styles.primaryBtn} onPress={handlePrepareTour}>
                  <Text style={styles.primaryBtnText}>➕ Dodaj kolejną turę</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.carryHint}>
                  Najpierw rozpocznij aktywną turę w zakładce „Aktywna tura”.
                </Text>
              )}
            </View>
          )}

          {showTourWorkspace && workingTour && (
            <>
              <View style={styles.section}>
                <TouchableOpacity
                  style={styles.sectionHeader}
                  onPress={toggleLoadingSection}>
                  <Text style={styles.sectionTitle}>📦 Załadunki</Text>
                  <Text style={styles.sectionToggle}>{showLoadingForm ? '▲' : '▼'}</Text>
                </TouchableOpacity>

                {showLoadingForm && (
                  <View style={styles.sectionBody}>
                    <View style={styles.row}>
                      <View style={styles.halfField}>
                        <Text style={styles.label}>Ciągnik:</Text>
                        <TextInput
                          style={styles.input}
                          value={tractorReg}
                          onChangeText={setTractorReg}
                          onEndEditing={() => void saveVehicleRegs(tractorReg, trailerReg)}
                          placeholder={`${DEFAULT_VEHICLE_REG_PREFIX}…`}
                          autoCapitalize="characters"
                        />
                      </View>
                      <View style={styles.halfField}>
                        <Text style={styles.label}>Naczepa:</Text>
                        <TextInput
                          style={styles.input}
                          value={trailerReg}
                          onChangeText={setTrailerReg}
                          onEndEditing={() => void saveVehicleRegs(tractorReg, trailerReg)}
                          placeholder={`${DEFAULT_VEHICLE_REG_PREFIX}…`}
                          autoCapitalize="characters"
                        />
                      </View>
                    </View>
                    <Text style={styles.formTitle}>
                      {editingLoadingId ? 'Edytuj załadunek' : 'Nowy załadunek'}
                    </Text>
                    <View style={styles.row}>
                      <View style={styles.halfField}>
                        <Text style={styles.label}>Data:</Text>
                        <TouchableOpacity style={styles.dateButton} onPress={() => setShowDatePicker(true)}>
                          <Text style={styles.dateButtonText}>{formatDatePL(loadingDateTime)}</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={styles.halfField}>
                        <Text style={styles.label}>Godzina:</Text>
                        <TouchableOpacity style={styles.dateButton} onPress={() => setShowTimePicker(true)}>
                          <Text style={styles.dateButtonText}>{formatTimePL(loadingDateTime)}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    {showDatePicker && (
                      <DateTimePicker value={loadingDateTime} mode="date" display="default" onChange={handleDateChange} />
                    )}
                    {showTimePicker && (
                      <DateTimePicker value={loadingDateTime} mode="time" is24Hour display="default" onChange={handleTimeChange} />
                    )}
                    <View style={styles.formGroup}>
                      <Text style={styles.label}>Nr załadunku:</Text>
                      <TextInput
                        style={[styles.input, styles.highlightInput]}
                        value={loadingNumber}
                        onChangeText={setLoadingNumber}
                        placeholder="np. 88695475"
                      />
                    </View>
                    <View style={styles.formGroup}>
                      <Text style={styles.label}>Miejsce załadunku:</Text>
                      <TextInput style={styles.input} value={loadingLocation} onChangeText={setLoadingLocation} placeholder="np. Neuss" />
                    </View>
                    {isPrimaryLoadingSlot(workingTour, editingLoadingId) && (
                      <View style={styles.formGroup}>
                        <Text style={styles.label}>Reszta z poprzedniej tury [L]:</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          value={loadingCarryOver}
                          onChangeText={setLoadingCarryOver}
                          placeholder="0"
                        />
                      </View>
                    )}
                    <View style={styles.formGroup}>
                      <Text style={styles.label}>Załadowano [L]:</Text>
                      <TextInput style={[styles.input, styles.highlightInput]} keyboardType="numeric" value={loadingLiters} onChangeText={setLoadingLiters} placeholder="np. 25000" />
                    </View>
                    <TouchableOpacity style={styles.saveButton} onPress={() => void handleSaveLoading()}>
                      <Text style={styles.buttonText}>
                        {editingLoadingId ? '💾 Zapisz zmiany' : '💾 Zapisz załadunek'}
                      </Text>
                    </TouchableOpacity>
                    {editingLoadingId && (
                      <TouchableOpacity style={styles.modalCancelBtn} onPress={handleCancelLoadingEdit}>
                        <Text style={styles.modalCancelText}>Anuluj edycję</Text>
                      </TouchableOpacity>
                    )}
                    {canCancelActiveTour && !editingLoadingId && (
                      <TouchableOpacity style={styles.cancelTourLinkBtn} onPress={handleCancelActiveTour}>
                        <Text style={styles.cancelTourLinkText}>✕ Anuluj dodawanie tury</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {workingTour.loadings.map((l, i) => (
                  <LoadingCard
                    key={l.id}
                    index={i}
                    loading={l}
                    tourId={workingTour.id}
                    onEdit={() => handleEditLoading(l)}
                    onRemove={() => handleRemoveLoading(l)}
                    onSaveDocumentation={async (updates) => {
                      await tours.updateLoading(l.id, updates);
                    }}
                  />
                ))}

              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitlePad}>
                  Rozładunki ({tours.sortedUnloadings.length}/{tours.maxUnloadings})
                  {isNextScreen ? ' · przygotowane' : ''}
                </Text>
                <TouchableOpacity
                  style={[styles.scanButton, (busy || !tours.canAddMoreUnloadings) && styles.disabled]}
                  onPress={() => void openCamera()}
                  disabled={busy || !tours.canAddMoreUnloadings}>
                  {busy ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.scanButtonText}>
                      {busy ? '' : 'Zeskanuj zlecenie'}
                    </Text>
                  )}
                </TouchableOpacity>

                {tours.sortedUnloadings.map((order, index) => (
                  <UnloadingCard
                    key={order.id}
                    index={index}
                    total={tours.sortedUnloadings.length}
                    order={order}
                    tourId={workingTour.id}
                    prepMode={isNextScreen}
                    onArrived={() => tours.markArrived(order.id)}
                    onSaveLiters={(liters) => tours.saveUnloadingLiters(order.id, liters)}
                    onSaveDocumentation={(updates) => tours.updateUnloading(order.id, updates)}
                    onEdit={() => openEditUnloadingModal(order)}
                    onMoveUp={() => tours.moveUnloading(order.id, 'up')}
                    onMoveDown={() => tours.moveUnloading(order.id, 'down')}
                    onRemove={() => tours.removeUnloading(order.id)}
                  />
                ))}
              </View>

              {isNextScreen ? (
                <TouchableOpacity style={styles.deletePreparedBtn} onPress={handleRemovePreparedTour}>
                  <Text style={styles.deletePreparedBtnText}>✕ Anuluj dodawanie tury</Text>
                </TouchableOpacity>
              ) : (
                showActiveWorkspace && (
                  <>
                    {canCancelActiveTour && (
                      <TouchableOpacity style={styles.deletePreparedBtn} onPress={handleCancelActiveTour}>
                        <Text style={styles.deletePreparedBtnText}>✕ Anuluj dodawanie tury</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity style={styles.completeTourBtn} onPress={handleCompleteTour}>
                      <Text style={styles.completeTourBtnText}>✓ Zakończ turę i zapisz w archiwum</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.prepareTourBtn} onPress={handlePrepareTour}>
                      <Text style={styles.prepareTourBtnText}>➕ Dodaj kolejną turę</Text>
                    </TouchableOpacity>
                  </>
                )
              )}
            </>
          )}

          {screen === 'archive' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitlePad}>📁 Archiwum tur</Text>
              {tours.archivedTours.length === 0 ? (
                <Text style={styles.emptyText}>Brak zakończonych tur.</Text>
              ) : (
                tours.archivedTours.map((tour) => (
                  <View key={tour.id} style={styles.archiveItem}>
                    <TouchableOpacity
                      style={styles.archiveItemMain}
                      onPress={() => {
                        setDetailTourId(tour.id);
                        setScreen('archive-detail');
                      }}>
                      <Text style={styles.archiveItemTitle}>
                        Tura #{tour.tourNumber} · {formatDatePL(tour.startedAt)}
                      </Text>
                      <Text style={styles.archiveItemMeta}>
                        {tour.completedAt ? formatDateTimePL(tour.completedAt) : '—'} ·{' '}
                        {getSortedUnloadings(tour).length} rozładunków
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.archiveActionBtn}
                      onPress={() => void handleExportPdf(tour)}
                      disabled={exportingPdfTourId === tour.id}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Text style={styles.archivePdfBtnText}>
                        {exportingPdfTourId === tour.id ? '…' : '📄'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.archiveDeleteBtn}
                      onPress={() => handleDeleteArchivedTour(tour)}
                      hitSlop={8}>
                      <Text style={styles.archiveDeleteBtnText}>🗑</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          )}

          {screen === 'archive-detail' && detailTour && (
            <View>
              <TouchableOpacity
                onPress={() => {
                  setScreen('archive');
                  setDetailTourId(null);
                }}
                style={styles.backLink}>
                <Text style={styles.backLinkText}>← Wróć do archiwum</Text>
              </TouchableOpacity>
              <Text style={styles.detailTitle}>
                Tura #{detailTour.tourNumber} · {formatDatePL(detailTour.startedAt)}
              </Text>
              <Text style={styles.detailMeta}>
                {formatDateTimePL(detailTour.startedAt)}
                {detailTour.completedAt ? ` — ${formatDateTimePL(detailTour.completedAt)}` : ''}
              </Text>
              {detailTour.carryOverLiters > 0 && (
                <Text style={styles.detailMeta}>
                  Reszta z poprzedniej: {detailTour.carryOverLiters.toLocaleString('pl-PL')} L
                </Text>
              )}
              {(detailTour.tractorRegistration || detailTour.trailerRegistration) && (
                <Text style={styles.detailMeta}>
                  Ciągnik: {detailTour.tractorRegistration || '—'} · Naczepa:{' '}
                  {detailTour.trailerRegistration || '—'}
                </Text>
              )}

              <Text style={styles.timelineTitle}>📦 Załadunki</Text>
              {detailTour.loadings.length === 0 ? (
                <Text style={styles.emptyText}>Brak załadunków.</Text>
              ) : (
                [...detailTour.loadings]
                  .sort((a, b) => a.dateTime.localeCompare(b.dateTime))
                  .map((l, i) => (
                    <LoadingCard
                      key={l.id}
                      index={i}
                      loading={l}
                      tourId={detailTour.id}
                      readOnly
                      onSaveDocumentation={async () => {}}
                    />
                  ))
              )}

              <TouchableOpacity
                style={[styles.pdfBtn, exportingPdfTourId === detailTour.id && styles.disabled]}
                onPress={() => void handleExportPdf(detailTour)}
                disabled={exportingPdfTourId === detailTour.id}
                activeOpacity={0.7}>
                <Text style={styles.pdfBtnText}>
                  {exportingPdfTourId === detailTour.id ? 'Generuję PDF…' : '📄 Generuj PDF'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.deleteArchiveBtn}
                onPress={() => handleDeleteArchivedTour(detailTour)}>
                <Text style={styles.deleteArchiveBtnText}>🗑 Usuń turę z archiwum</Text>
              </TouchableOpacity>

              <Text style={styles.timelineTitle}>Przebieg trasy</Text>
              {getSortedUnloadings(detailTour).map((o, i) => (
                <View key={o.id} style={styles.timelineItem}>
                  <Text style={styles.timelineIndex}>#{i + 1}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.timelineAddr}>{o.address.split('\n')[0]}</Text>
                    {o.arrivedAt && (
                      <Text style={styles.timelineTime}>Przyjazd: {formatDateTimePL(o.arrivedAt)}</Text>
                    )}
                    {o.completedAt && (
                      <Text style={styles.timelineTime}>
                        ✓ {formatDateTimePL(o.completedAt)} · {o.actualLiters} L
                      </Text>
                    )}
                  </View>
                </View>
              ))}

              {getSortedUnloadings(detailTour).map((order, index) => (
                <UnloadingCard
                  key={order.id}
                  index={index}
                  total={getSortedUnloadings(detailTour).length}
                  order={order}
                  tourId={detailTour.id}
                  onArrived={async () => {}}
                  onSaveLiters={async () => {}}
                  onSaveDocumentation={async () => {}}
                  onEdit={() => {}}
                  onMoveUp={() => {}}
                  onMoveDown={() => {}}
                  onRemove={() => {}}
                  readOnly
                />
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Start tour modal */}
      <Modal visible={showStartModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Nowa tura</Text>
            <Text style={styles.modalHint}>
              Możesz najpierw zeskanować zlecenia rozładunku, a załadunek wpisać późlej. Uzupełnij też
              rejestrację ciągnika i naczepy w sekcji Załadunki.
            </Text>
            {tours.suggestedCarryOver > 0 && (
              <Text style={styles.carryHint}>
                Z poprzedniej tury zostało: {tours.suggestedCarryOver.toLocaleString('pl-PL')} L
              </Text>
            )}
            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 12 }]} onPress={() => void handleStartTour()}>
              <Text style={styles.primaryBtnText}>Rozpocznij turę</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowStartModal(false)}>
              <Text style={styles.modalCancelText}>Anuluj</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Tank correction modal */}
      <Modal visible={tankEditModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Korekta ilości w zbiorniku</Text>
            <Text style={styles.modalHint}>
              Wpisz rzeczywistą ilość AdBlue w cysternie. Z załadunków wynika:{' '}
              {tankEditCalculated.toLocaleString('pl-PL')} L
            </Text>
            <View style={styles.formGroup}>
              <Text style={styles.label}>Ilość w zbiorniku [L]:</Text>
              <TextInput
                style={[styles.input, styles.highlightInput]}
                keyboardType="numeric"
                value={tankEditInput}
                onChangeText={setTankEditInput}
                placeholder="np. 25000"
                autoFocus
              />
            </View>
            <TouchableOpacity style={styles.saveButton} onPress={() => void handleSaveTankEdit()}>
              <Text style={styles.buttonText}>💾 Zapisz korektę</Text>
            </TouchableOpacity>
            {tankCorrected && (
              <TouchableOpacity style={styles.modalSecondaryBtn} onPress={() => void handleResetTankEdit()}>
                <Text style={styles.modalSecondaryBtnText}>Przywróć z załadunków</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setTankEditModalVisible(false)}>
              <Text style={styles.modalCancelText}>Anuluj</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Scan modal */}
      <Modal visible={scanModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingUnloadingId ? 'Edytuj rozładunek' : 'Nowy rozładunek ze zdjęcia'}
            </Text>
            <Text style={styles.modalHint}>
              {editingUnloadingId
                ? 'Zmień adres lub planowaną ilość litrów.'
                : scanPlanned.trim()
                  ? 'Sprawdź dane ze zdjęcia.'
                  : 'Wpisz litry z kolumny Verpackung (np. 3000).'}
            </Text>
            <View style={styles.formGroup}>
              <Text style={styles.label}>Adres:</Text>
              <TextInput style={[styles.input, styles.textArea]} multiline value={scanAddress} onChangeText={setScanAddress} />
            </View>
            <View style={styles.formGroup}>
              <Text style={styles.label}>Planowana ilość [l]:</Text>
              <TextInput
                style={[styles.input, styles.highlightInput, scanPlannedError && styles.inputError]}
                keyboardType="numeric"
                value={scanPlanned}
                onChangeText={(t) => { setScanPlanned(t); setScanPlannedError(false); }}
                placeholder="np. 3000"
                autoFocus={focusPlannedOnOpen && !scanPlanned}
              />
              {scanPlannedError && <Text style={styles.fieldError}>Wpisz planowane litry.</Text>}
            </View>
            {editingUnloadingId ? (
              <TouchableOpacity
                style={[styles.saveButton, !canConfirmScan && styles.disabled]}
                onPress={() => void handleConfirmScan(false)}
                disabled={!canConfirmScan}>
                <Text style={styles.buttonText}>Zapisz zmiany</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  style={[styles.saveButton, !canConfirmScan && styles.disabled]}
                  onPress={() => void handleConfirmScan(true)}
                  disabled={!canConfirmScan}>
                  <Text style={styles.buttonText}>Dodaj i skanuj kolejny</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalSecondaryBtn}
                  onPress={() => void handleConfirmScan(false)}
                  disabled={!canConfirmScan}>
                  <Text style={styles.modalSecondaryBtnText}>Dodaj i wróć</Text>
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity style={styles.modalCancelBtn} onPress={closeScanModal}>
              <Text style={styles.modalCancelText}>Anuluj</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={exportingPdfTourId !== null} animationType="fade" transparent>
        <View style={styles.pdfModalOverlay}>
          <View style={styles.pdfModalCard}>
            <ActivityIndicator size="large" color="#1565c0" />
            <Text style={styles.pdfModalTitle}>Generuję PDF</Text>
            <Text style={styles.pdfModalStatus}>{pdfExportStatus ?? 'Proszę czekać…'}</Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f5f5' },
  flex: { flex: 1 },
  loadingScreen: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topNav: { flexDirection: 'row', paddingTop: 48, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#e0e0e0' },
  preparedPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#eef3f8',
    borderBottomWidth: 1,
    borderColor: '#d8e2ec',
  },
  preparedPickerChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#c5d5e5',
  },
  preparedPickerChipActive: { backgroundColor: '#5a4a00', borderColor: '#5a4a00' },
  preparedPickerChipText: { fontSize: 11, fontWeight: '600', color: '#1a3a5c' },
  preparedPickerChipTextActive: { color: '#fff' },
  preparedBanner: {
    backgroundColor: '#fff8e6',
    borderBottomWidth: 1,
    borderBottomColor: '#f0d78c',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  preparedBannerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  preparedBannerTitleBlock: { flex: 1, paddingRight: 8 },
  preparedBannerTitle: { color: '#5a4a00', fontSize: 13, fontWeight: '700' },
  preparedBannerMeta: { color: '#8a7340', fontSize: 11, marginTop: 1 },
  preparedCancelLink: { color: '#c62828', fontSize: 11, fontWeight: '600' },
  preparedBannerStats: { flexDirection: 'row', gap: 6 },
  preparedStat: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#f0d78c',
    paddingVertical: 5,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  preparedStatLabel: { color: '#8a7340', fontSize: 9, fontWeight: '600' },
  preparedStatValue: { color: '#5a4a00', fontSize: 12, fontWeight: '800', marginTop: 2 },
  prepareTourBtn: {
    marginHorizontal: 14,
    marginTop: 2,
    marginBottom: 16,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#fff8e1',
    borderWidth: 1,
    borderColor: '#ffd966',
    alignItems: 'center',
  },
  prepareTourBtnText: { color: '#7a5c00', fontSize: 11, fontWeight: '600' },
  deletePreparedBtn: {
    backgroundColor: '#fff0f0',
    borderWidth: 1,
    borderColor: '#f5c2c7',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 6,
  },
  deletePreparedBtnText: { color: '#dc3545', fontSize: 11, fontWeight: '600' },
  cancelTourLinkBtn: { marginTop: 6, alignItems: 'center', paddingVertical: 4 },
  cancelTourLinkText: { color: '#dc3545', fontSize: 11, fontWeight: '600' },
  navBtn: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  navBtnActive: { borderBottomWidth: 3, borderBottomColor: '#007BFF' },
  navBtnText: { fontSize: 11, color: '#666', fontWeight: '600', textAlign: 'center' },
  navBtnTextActive: { color: '#007BFF' },
  statusBar: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
  },
  statusTitle: { color: '#1a3a5c', fontSize: 14, fontWeight: '700' },
  statusMeta: { color: '#64748b', fontSize: 11, marginTop: 1, marginBottom: 6 },
  statusStatsRow: { flexDirection: 'row', gap: 4 },
  statusStatItem: {
    flex: 1,
    backgroundColor: '#f0f4f8',
    borderRadius: 6,
    paddingVertical: 5,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  statusStatItemHighlight: { backgroundColor: '#e8f5e9' },
  statusStatLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  statusStatLabel: { color: '#64748b', fontSize: 9, fontWeight: '600', textAlign: 'center' },
  statusStatValue: { color: '#1a3a5c', fontSize: 11, fontWeight: '800', marginTop: 2, textAlign: 'center' },
  statusStatValuePlan: { color: '#1565c0' },
  statusStatValueRemaining: { fontSize: 11 },
  tankEditIconBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  tankEditIconBtnInline: { position: 'relative', top: 0, right: 0 },
  tankEditIconBtnDark: { backgroundColor: 'rgba(255,255,255,0.15)' },
  tankEditIconBtnLight: { backgroundColor: '#e8f0fe' },
  tankEditIconGlyph: { fontSize: 10, lineHeight: 11, includeFontPadding: false },
  tankEditIconGlyphDark: { color: '#b8d4f0' },
  tankEditIconGlyphLight: { color: '#1565c0' },
  container: { padding: 12, paddingBottom: 40 },
  emptyTour: { backgroundColor: '#fff', borderRadius: 10, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#e0e0e0' },
  emptyTourTitle: { fontSize: 20, fontWeight: '700', color: '#1a3a5c', marginBottom: 8 },
  emptyTourText: { fontSize: 14, color: '#666', textAlign: 'center', lineHeight: 20 },
  carryHint: { fontSize: 14, color: '#28a745', fontWeight: '600', marginTop: 12 },
  primaryBtn: { backgroundColor: '#007BFF', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 16, width: '100%' },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  section: { backgroundColor: '#fff', borderRadius: 10, marginBottom: 16, borderWidth: 1, borderColor: '#e0e0e0', overflow: 'hidden', paddingBottom: 8 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', padding: 14 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#333' },
  sectionTitlePad: { fontSize: 17, fontWeight: '700', color: '#333', padding: 14, paddingBottom: 4 },
  sectionToggle: { fontSize: 14, color: '#666' },
  sectionBody: { paddingHorizontal: 14, paddingBottom: 8 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  halfField: { flex: 1 },
  formGroup: { marginBottom: 12 },
  label: { fontSize: 13, color: '#555', marginBottom: 4, fontWeight: '600' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 15 },
  textArea: { minHeight: 72, textAlignVertical: 'top' },
  highlightInput: { borderColor: '#007BFF', borderWidth: 2 },
  inputError: { borderColor: '#dc3545' },
  fieldError: { color: '#dc3545', fontSize: 12, marginTop: 4 },
  dateButton: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, alignItems: 'center' },
  dateButtonText: { fontSize: 15, fontWeight: '600' },
  saveButton: { backgroundColor: '#28a745', padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  scanButton: {
    backgroundColor: '#007BFF',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 6,
  },
  scanButtonText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  formTitle: { fontSize: 15, fontWeight: '700', color: '#1a3a5c', marginBottom: 10 },
  completeTourBtn: {
    backgroundColor: '#6c757d',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 6,
  },
  completeTourBtnText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  archiveItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  archiveItemMain: { flex: 1, marginRight: 8 },
  archiveItemTitle: { fontSize: 16, fontWeight: '700', color: '#1a3a5c' },
  archiveItemMeta: { fontSize: 13, color: '#666', marginTop: 4 },
  archiveDeleteBtn: { padding: 6 },
  archiveActionBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  archivePdfBtnText: { fontSize: 18 },
  archiveDeleteBtnText: { fontSize: 18 },
  deleteArchiveBtn: {
    marginHorizontal: 14,
    marginBottom: 16,
    padding: 14,
    borderRadius: 8,
    backgroundColor: '#fff0f0',
    borderWidth: 1,
    borderColor: '#f5c2c7',
    alignItems: 'center',
  },
  deleteArchiveBtnText: { color: '#dc3545', fontSize: 15, fontWeight: '700' },
  emptyText: { padding: 14, color: '#888', fontStyle: 'italic' },
  backLink: { marginBottom: 12 },
  backLinkText: { color: '#007BFF', fontSize: 15, fontWeight: '600' },
  detailTitle: { fontSize: 20, fontWeight: '700', color: '#1a3a5c' },
  detailMeta: { fontSize: 14, color: '#666', marginTop: 4, marginBottom: 4 },
  pdfBtn: {
    backgroundColor: '#007BFF',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 6,
    alignItems: 'center',
    marginHorizontal: 14,
    marginVertical: 10,
  },
  pdfBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  pdfModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  pdfModalCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 24,
    minWidth: 260,
    alignItems: 'center',
    gap: 10,
  },
  pdfModalTitle: { fontSize: 17, fontWeight: '700', color: '#1a3a5c', marginTop: 8 },
  pdfModalStatus: { fontSize: 13, color: '#666', textAlign: 'center', lineHeight: 18 },
  timelineTitle: { fontSize: 16, fontWeight: '700', color: '#333', marginTop: 8, marginBottom: 8 },
  timelineItem: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 8, padding: 10, marginBottom: 6, borderWidth: 1, borderColor: '#e0e0e0' },
  timelineIndex: { fontWeight: '700', color: '#1a3a5c', marginRight: 10, fontSize: 14 },
  timelineAddr: { fontSize: 14, fontWeight: '600', color: '#333' },
  timelineTime: { fontSize: 12, color: '#555', marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: 32 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  modalHint: { fontSize: 13, color: '#666', marginBottom: 12 },
  modalSecondaryBtn: { padding: 14, alignItems: 'center' },
  modalSecondaryBtnText: { color: '#007BFF', fontSize: 15, fontWeight: '600' },
  modalCancelBtn: { padding: 10, alignItems: 'center' },
  modalCancelText: { color: '#888', fontSize: 14 },
});
