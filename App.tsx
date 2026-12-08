import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { AppMenu } from './components/AppMenu';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { FirebaseSetupScreen } from './components/FirebaseSetupScreen';
import { LoadingCard } from './components/LoadingCard';
import { LoginScreen } from './components/LoginScreen';
import { PreparedTourCard } from './components/PreparedTourCard';
import { PreparedTourStats } from './components/PreparedTourStats';
import { TourRouteMap } from './components/TourRouteMap';
import { UnloadingCard } from './components/UnloadingCard';
import { WorkDaysScreen } from './components/WorkDaysScreen';
import { FuelingsScreen } from './components/FuelingsScreen';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppThemeProvider, useAppTheme } from './contexts/AppThemeContext';
import { useTours } from './hooks/use-tours';
import { createAppStyles } from './styles/create-app-styles';
import { DEFAULT_VEHICLE_REG_PREFIX, formatDatePL, formatDateTimePL, formatTimePL, LoadingInfo, Tour, UnloadingOrder } from './types/tour';
import { getSortedUnloadings, calcTotalAvailableRaw, hasTankLitersOverride, isPrimaryLoadingSlot } from './utils/tour-calc';
import { extractOrderFromPhoto, isExtractedOrderComplete } from './utils/extract-order';
import { hasLoadingMapData } from './utils/tour-map';
import { exportTourPdf } from './utils/tour-pdf';

type Screen = 'active' | 'work-time' | 'fueling' | 'next' | 'archive' | 'archive-detail' | 'menu';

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
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAppStyles(colors), [colors]);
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
  remainingPlannedUnloadings,
  tankPlanDifference,
  onEditTankLiters,
  tankCorrected,
}: {
  tour: Tour;
  tankLiters: number;
  plannedUnloadings: number;
  totalUnloaded: number;
  remainingLiters: number;
  remainingPlannedUnloadings: number;
  tankPlanDifference: number;
  onEditTankLiters?: () => void;
  tankCorrected?: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAppStyles(colors), [colors]);
  const loadingAt = getPrimaryLoadingDateTime(tour);
  const loadingNumbers = getLoadingNumbersLabel(tour);
  const diffPositive = tankPlanDifference > 0;
  const diffNegative = tankPlanDifference < 0;
  const diffHint = diffPositive ? 'ponad plan' : diffNegative ? 'brakuje' : 'zgodnie z planem';
  const diffColor = diffPositive ? colors.diffPositive : diffNegative ? colors.diffNegative : colors.diffNeutral;
  const diffBg = diffPositive ? colors.successBg : diffNegative ? colors.dangerBg : colors.statTile;
  const diffPrefix = diffPositive ? '+' : '';

  return (
    <View style={styles.statusBar}>
      <View style={styles.statusHeaderRow}>
        <Text style={styles.statusTitle}>Tura #{tour.tourNumber}</Text>
        <View style={styles.statusMetaBlock}>
          <Text style={styles.statusMetaRight}>
            {formatDatePL(loadingAt)} · {formatTimePL(loadingAt)}
          </Text>
          {loadingNumbers !== '—' ? (
            <Text style={styles.statusMetaRight}>Nr {loadingNumbers}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.statusStatsGrid}>
        <View style={styles.statusStatsRow}>
          <View style={styles.statusStatItem}>
            <View style={styles.statusStatLabelRow}>
              <Text style={styles.statusStatLabel} numberOfLines={2} adjustsFontSizeToFit>
                Po załadowaniu
              </Text>
              {onEditTankLiters && (
                <TankEditIconButton onPress={onEditTankLiters} variant="onLight" inline />
              )}
            </View>
            <Text style={styles.statusStatValue} numberOfLines={1} adjustsFontSizeToFit>
              {tankLiters.toLocaleString('pl-PL')} L{tankCorrected ? '*' : ''}
            </Text>
          </View>
          <View style={styles.statusStatItem}>
            <Text style={styles.statusStatLabel} numberOfLines={2} adjustsFontSizeToFit>
              Zaplanowane litry
            </Text>
            <Text style={[styles.statusStatValue, styles.statusStatValuePlan]} numberOfLines={1} adjustsFontSizeToFit>
              {plannedUnloadings.toLocaleString('pl-PL')} L
            </Text>
          </View>
          <View style={styles.statusStatItem}>
            <Text style={styles.statusStatLabel} numberOfLines={2} adjustsFontSizeToFit>
              Rozładowano
            </Text>
            <Text style={styles.statusStatValue} numberOfLines={1} adjustsFontSizeToFit>
              {totalUnloaded.toLocaleString('pl-PL')} L
            </Text>
          </View>
        </View>

        <View style={styles.statusStatsRow}>
          <View style={[styles.statusStatItem, styles.statusStatItemHighlight]}>
            <Text style={styles.statusStatLabel}>Zostało</Text>
            <Text
              style={[
                styles.statusStatValue,
                styles.statusStatValueRemaining,
                { color: remainingLiters < 1000 ? colors.diffNegative : colors.diffPositive },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {remainingLiters.toLocaleString('pl-PL')} L
            </Text>
          </View>
          <View style={styles.statusStatItem}>
            <Text style={styles.statusStatLabel} numberOfLines={2} adjustsFontSizeToFit>
              Do rozładowania
            </Text>
            <Text style={[styles.statusStatValue, styles.statusStatValuePlan]} numberOfLines={1} adjustsFontSizeToFit>
              {remainingPlannedUnloadings.toLocaleString('pl-PL')} L
            </Text>
          </View>
          <View style={[styles.statusStatItem, { backgroundColor: diffBg }]}>
            <Text style={styles.statusStatLabel}>Różnica</Text>
            <Text
              style={[styles.statusStatValue, styles.statusStatValueDiff, { color: diffColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {diffPrefix}
              {tankPlanDifference.toLocaleString('pl-PL')} L
            </Text>
            <Text style={[styles.statusStatHint, { color: diffColor }]} numberOfLines={2} adjustsFontSizeToFit>
              {diffHint}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function AppContent() {
  const { colors, mode } = useAppTheme();
  const styles = useMemo(() => createAppStyles(colors), [colors]);
  const tours = useTours();
  const [screen, setScreen] = useState<Screen>('active');
  const screenRef = useRef<Screen>(screen);
  const screenHistoryRef = useRef<Screen[]>([]);
  const [detailTourId, setDetailTourId] = useState<string | null>(null);
  const [expandedPreparedTourId, setExpandedPreparedTourId] = useState<string | null>(null);

  const [showStartModal, setShowStartModal] = useState(false);

  const [editingLoadingId, setEditingLoadingId] = useState<string | null>(null);
  const [loadingNumber, setLoadingNumber] = useState('');
  const [loadingDateTime, setLoadingDateTime] = useState(new Date());
  const [loadingLocation, setLoadingLocation] = useState('');
  const [loadingAddress, setLoadingAddress] = useState('');
  const [loadingLatitude, setLoadingLatitude] = useState<number | null>(null);
  const [loadingLongitude, setLoadingLongitude] = useState<number | null>(null);
  const [loadingGpsBusy, setLoadingGpsBusy] = useState(false);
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

  screenRef.current = screen;

  const navigateScreen = useCallback((next: Screen) => {
    setScreen((current) => {
      if (current !== next) {
        screenHistoryRef.current = [...screenHistoryRef.current, current].slice(-30);
      }
      return next;
    });
  }, []);

  const replaceScreen = useCallback((next: Screen) => {
    setScreen(next);
  }, []);

  const goBackScreen = useCallback((): boolean => {
    if (screenHistoryRef.current.length === 0) return false;
    if (screenRef.current === 'archive-detail') {
      setDetailTourId(null);
    }
    const prev = screenHistoryRef.current[screenHistoryRef.current.length - 1];
    screenHistoryRef.current = screenHistoryRef.current.slice(0, -1);
    setScreen(prev);
    return true;
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const onHardwareBack = () => {
      if (tankEditModalVisible) {
        setTankEditModalVisible(false);
        return true;
      }
      if (scanModalVisible) {
        setScanModalVisible(false);
        return true;
      }
      if (showStartModal) {
        setShowStartModal(false);
        return true;
      }
      if (showDatePicker) {
        setShowDatePicker(false);
        return true;
      }
      if (showTimePicker) {
        setShowTimePicker(false);
        return true;
      }
      if (showLoadingForm) {
        setShowLoadingForm(false);
        return true;
      }
      return goBackScreen();
    };

    const sub = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    return () => sub.remove();
  }, [
    goBackScreen,
    tankEditModalVisible,
    scanModalVisible,
    showStartModal,
    showDatePicker,
    showTimePicker,
    showLoadingForm,
  ]);

  useEffect(() => {
    if (screen === 'active' && activeTour && workingTourId !== activeTour.id) {
      setWorkingTourId(activeTour.id);
    }
  }, [screen, activeTour?.id, workingTourId, setWorkingTourId]);

  useEffect(() => {
    if (expandedPreparedTourId && !preparedTours.some((t) => t.id === expandedPreparedTourId)) {
      setExpandedPreparedTourId(null);
    }
  }, [preparedTours, expandedPreparedTourId]);

  useEffect(() => {
    if (!workingTour || showLoadingForm) return;
    setTractorReg(workingTour.tractorRegistration || DEFAULT_VEHICLE_REG_PREFIX);
    setTrailerReg(workingTour.trailerRegistration || DEFAULT_VEHICLE_REG_PREFIX);
  }, [
    workingTour?.id,
    workingTour?.tractorRegistration,
    workingTour?.trailerRegistration,
    showLoadingForm,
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
    const remaining = tours.activeRemainingLiters.toLocaleString('pl-PL');
    const message = nextPrepared
      ? `Pozostało ${remaining} L. Reszta zostanie przeniesiona do przygotowanej Tury #${nextPrepared.tourNumber}. Aktywuj ją w zakładce „Kolejna tura”.`
      : `Pozostało ${remaining} L — zostanie zapamiętane na następną turę.`;

    Alert.alert('Zakończyć turę i zapisać w archiwum?', message, [
      { text: 'Nie', style: 'cancel' },
      {
        text: 'Zakończ turę',
        onPress: () => {
          void (async () => {
            const preparedId = await tours.completeTour();
            setShowLoadingForm(false);
            resetLoadingForm();
            setExpandedPreparedTourId(null);
            if (preparedId) {
              tours.setWorkingTourId(preparedId);
            }
            replaceScreen('active');
          })();
        },
      },
    ]);
  };

  const handleActivatePreparedTour = (tourId: string) => {
    const tour = preparedTours.find((t) => t.id === tourId);
    if (!tour) return;
    if (activeTour) {
      Alert.alert(
        'Aktywna tura już istnieje',
        'Zakończ bieżącą turę, zanim aktywujesz przygotowaną.',
      );
      return;
    }

    Alert.alert(
      'Aktywować turę?',
      `${tour.label} stanie się aktywną turą i będzie dostępna w zakładce „Aktywna tura”.`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Aktywuj turę',
          onPress: () => {
            void (async () => {
              await tours.activatePreparedTour(tourId);
              setExpandedPreparedTourId(null);
              resetLoadingForm();
              setShowLoadingForm(false);
              navigateScreen('active');
            })();
          },
        },
      ],
    );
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
              const newTourId = await tours.prepareTour();
              resetLoadingForm();
              setShowLoadingForm(false);
              setExpandedPreparedTourId(newTourId);
              navigateScreen('next');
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

  const handleRemovePreparedTour = (tourId: string) => {
    const tour = preparedTours.find((t) => t.id === tourId);
    if (!tour || screen !== 'next') return;
    Alert.alert(
      'Usunąć turę?',
      `Tura #${tour.tourNumber} i wszystkie wprowadzone dane zostaną usunięte.`,
      [
        { text: 'Nie', style: 'cancel' },
        {
          text: 'Usuń turę',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (workingTour?.id === tourId && editingLoadingId) {
                resetLoadingForm();
                setShowLoadingForm(false);
              }
              await tours.removePreparedTour(tourId);
              if (expandedPreparedTourId === tourId) {
                setExpandedPreparedTourId(null);
              }
              if (activeTour) {
                tours.setWorkingTourId(activeTour.id);
              } else {
                tours.setWorkingTourId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const togglePreparedTour = (tourId: string) => {
    if (expandedPreparedTourId === tourId) {
      setExpandedPreparedTourId(null);
      resetLoadingForm();
      setShowLoadingForm(false);
      return;
    }
    setExpandedPreparedTourId(tourId);
    tours.setWorkingTourId(tourId);
    resetLoadingForm();
    setShowLoadingForm(false);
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
                replaceScreen('archive');
              }
            })();
          },
        },
      ],
    );
  };

  const goActiveScreen = () => {
    navigateScreen('active');
    setDetailTourId(null);
    if (activeTour) setWorkingTourId(activeTour.id);
  };

  const goNextScreen = () => {
    navigateScreen('next');
    setDetailTourId(null);
  };

  const resetLoadingForm = () => {
    setEditingLoadingId(null);
    setLoadingDateTime(new Date());
    setLoadingLocation('');
    setLoadingAddress('');
    setLoadingLatitude(null);
    setLoadingLongitude(null);
    setLoadingGpsBusy(false);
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

  const openAddLoadingForm = () => {
    resetLoadingForm();
    if (workingTour) {
      setTractorReg(workingTour.tractorRegistration || DEFAULT_VEHICLE_REG_PREFIX);
      setTrailerReg(workingTour.trailerRegistration || DEFAULT_VEHICLE_REG_PREFIX);
    }
    if (workingTour && isPrimaryLoadingSlot(workingTour, null)) {
      prefillCarryOverForPrimary();
    }
    setShowLoadingForm(true);
  };

  const handleEditLoading = (loading: LoadingInfo) => {
    if (workingTour) {
      setTractorReg(workingTour.tractorRegistration || DEFAULT_VEHICLE_REG_PREFIX);
      setTrailerReg(workingTour.trailerRegistration || DEFAULT_VEHICLE_REG_PREFIX);
    }
    setEditingLoadingId(loading.id);
    setLoadingNumber(loading.loadingNumber);
    setLoadingDateTime(new Date(loading.dateTime));
    setLoadingLocation(loading.location);
    setLoadingAddress(loading.address ?? '');
    setLoadingLatitude(
      typeof loading.latitude === 'number' && Number.isFinite(loading.latitude)
        ? loading.latitude
        : null,
    );
    setLoadingLongitude(
      typeof loading.longitude === 'number' && Number.isFinite(loading.longitude)
        ? loading.longitude
        : null,
    );
    setLoadingLiters(String(loading.liters));
    if (workingTour && isPrimaryLoadingSlot(workingTour, loading.id)) {
      setLoadingCarryOver(String(workingTour.carryOverLiters));
    } else {
      setLoadingCarryOver('0');
    }
    setShowLoadingForm(true);
  };

  const handleCancelLoadingEdit = () => {
    closeLoadingForm();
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

  const closeLoadingForm = () => {
    resetLoadingForm();
    setShowLoadingForm(false);
  };

  const handleCaptureLoadingGps = async () => {
    setLoadingGpsBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Lokalizacja', 'Zezwól na dostęp do lokalizacji, aby zapisać GPS załadunku.');
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = position.coords;
      setLoadingLatitude(latitude);
      setLoadingLongitude(longitude);

      try {
        const places = await Location.reverseGeocodeAsync({ latitude, longitude });
        const place = places[0];
        if (place) {
          const parts = [
            [place.street, place.streetNumber].filter(Boolean).join(' '),
            [place.postalCode, place.city || place.subregion].filter(Boolean).join(' '),
            place.country,
          ].filter((part) => part && part.trim().length > 0);
          if (parts.length > 0) {
            setLoadingAddress(parts.join(', '));
          }
          if (!loadingLocation.trim() && (place.city || place.subregion || place.name)) {
            setLoadingLocation(place.city || place.subregion || place.name || '');
          }
        }
      } catch {
        // współrzędne i tak są zapisane
      }
    } catch {
      Alert.alert('GPS', 'Nie udało się pobrać lokalizacji. Spróbuj ponownie.');
    } finally {
      setLoadingGpsBusy(false);
    }
  };

  const handleClearLoadingGps = () => {
    setLoadingLatitude(null);
    setLoadingLongitude(null);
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

    const address = loadingAddress.trim() || undefined;
    const hasGps =
      loadingLatitude != null &&
      loadingLongitude != null &&
      Number.isFinite(loadingLatitude) &&
      Number.isFinite(loadingLongitude);

    try {
      await tours.setTourVehicle(tractorReg, trailerReg);

      if (isPrimaryLoadingSlot(workingTour, editingLoadingId)) {
        const carry = parseFloat(loadingCarryOver.replace(',', '.')) || 0;
        await tours.setTourCarryOver(carry);
      }

      const payload = {
        loadingNumber: loadingNumber.trim(),
        dateTime: loadingDateTime.toISOString(),
        location: loadingLocation.trim(),
        address,
        latitude: hasGps ? loadingLatitude : undefined,
        longitude: hasGps ? loadingLongitude : undefined,
        liters,
      };

      if (editingLoadingId) {
        await tours.updateLoading(editingLoadingId, payload);
      } else {
        await tours.addLoading(payload);
      }

      closeLoadingForm();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Nie udało się zapisać załadunku.';
      Alert.alert('Błąd', message);
    }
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
      const { order: extracted, error } = await extractOrderFromPhoto(uri);
      setOcrProcessing(false);

      if (extracted && isExtractedOrderComplete(extracted)) {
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

      if (extracted && extracted.address.trim().length >= 5) {
        showScanModal(extracted.address, extracted.plannedLiters, extracted.plannedLiters <= 0);
        if (extracted.plannedLiters <= 0) {
          Alert.alert(
            'Częściowy odczyt',
            'Adres OK, ale nie udało się odczytać litrów z kolumny Verpackung. Uzupełnij ręcznie.',
          );
        }
        return;
      }

      if (extracted && extracted.plannedLiters > 0) {
        showScanModal(extracted.address, extracted.plannedLiters, !extracted.address.trim());
        Alert.alert(
          'Częściowy odczyt',
          `Litry: ${extracted.plannedLiters.toLocaleString('pl-PL')} L. Uzupełnij adres rozładunku (sekcja Entladung).`,
        );
        return;
      }

      showScanModal('', 0, true);
      Alert.alert(
        'Nie odczytano zlecenia',
        [
          error || 'OCR nie rozpoznał adresu ani litrów.',
          '',
          'Wskazówki:',
          '• Zrób ostre zdjęcie całego ekranu Stopp-Info',
          '• Muszą być widoczne: Entladung + Verpackung (… l)',
          '• Unikaj odbić światła na ekranie',
          '',
          'Możesz też wpisać dane ręcznie w formularzu.',
        ].join('\n'),
      );
    } catch {
      setOcrProcessing(false);
      Alert.alert('Błąd OCR', 'Nie udało się odczytać zdjęcia. Sprawdź internet i spróbuj ponownie.');
    }
  };

  const openCamera = async () => {
    if (!workingTour) return false;
    if (!tours.canAddMoreUnloadings) {
      Alert.alert('Limit', `Maksymalnie ${tours.maxUnloadings} rozładunków.`);
      return false;
    }

    const pickSource = (): Promise<'camera' | 'gallery' | null> =>
      new Promise((resolve) => {
        Alert.alert('Zeskanuj zlecenie', 'Zrób zdjęcie ekranu Stopp-Info (Entladung + Verpackung).', [
          {
            text: 'Aparat',
            onPress: () => resolve('camera'),
          },
          {
            text: 'Galeria',
            onPress: () => resolve('gallery'),
          },
          { text: 'Anuluj', style: 'cancel', onPress: () => resolve(null) },
        ]);
      });

    const source = await pickSource();
    if (!source) return false;

    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Brak uprawnień', 'Zezwól na dostęp do aparatu.');
        return false;
      }
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Brak uprawnień', 'Zezwól na dostęp do galerii.');
        return false;
      }
    }

    setScanning(true);
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 1, allowsEditing: false })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 1,
            allowsEditing: false,
          });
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
      const prev = tours.sortedUnloadings.find((o) => o.id === editingUnloadingId);
      const nextAddress = scanAddress.trim();
      const addressChanged = prev ? prev.address.trim() !== nextAddress : true;
      await tours.updateUnloading(editingUnloadingId, {
        address: nextAddress,
        plannedLiters: planned,
        ...(addressChanged
          ? { latitude: undefined, longitude: undefined }
          : {}),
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
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingLabel, { color: colors.text }]}>Ładowanie aplikacji…</Text>
      </View>
    );
  }

  const busy = scanning || ocrProcessing;
  const canConfirmScan = scanAddress.trim().length >= 3 && parsePlannedInput(scanPlanned) > 0;
  const detailTour = detailTourId ? tours.getTourById(detailTourId) : null;

  const showActiveWorkspace = screen === 'active' && !!activeTour;

  const renderTourEditor = (prepMode: boolean) => {
    if (!workingTour) return null;

    return (
      <>
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitleInline} numberOfLines={1}>
              📦 Załadunki
            </Text>
            {!showLoadingForm && (
              <TouchableOpacity style={styles.sectionHeaderBtnOutline} onPress={openAddLoadingForm}>
                <Text style={styles.sectionHeaderBtnOutlineText}>+ Dodaj załadunek</Text>
              </TouchableOpacity>
            )}
          </View>

          {showLoadingForm && (
            <View style={styles.sectionBody}>
              <View style={styles.row}>
                <View style={styles.halfField}>
                  <Text style={styles.label}>Ciągnik:</Text>
                  <TextInput
                    style={styles.input}
                    value={tractorReg}
                    onChangeText={setTractorReg}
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
              <View style={styles.formGroup}>
                <Text style={styles.label}>Adres (do mapy):</Text>
                <TextInput
                  style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
                  value={loadingAddress}
                  onChangeText={setLoadingAddress}
                  placeholder="ulica, kod, miasto"
                  multiline
                />
              </View>
              <View style={styles.formGroup}>
                <Text style={styles.label}>Lokalizacja GPS:</Text>
                {loadingLatitude != null && loadingLongitude != null ? (
                  <Text style={[styles.label, { marginBottom: 8, color: colors.textMuted }]}>
                    {loadingLatitude.toFixed(5)}, {loadingLongitude.toFixed(5)}
                  </Text>
                ) : (
                  <Text style={[styles.label, { marginBottom: 8, color: colors.textMuted }]}>
                    Brak współrzędnych — wpisz adres lub pobierz GPS
                  </Text>
                )}
                <View style={styles.row}>
                  <TouchableOpacity
                    style={[styles.sectionHeaderBtnOutline, { flex: 1 }, loadingGpsBusy && styles.disabled]}
                    onPress={() => void handleCaptureLoadingGps()}
                    disabled={loadingGpsBusy}>
                    {loadingGpsBusy ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : (
                      <Text style={styles.sectionHeaderBtnOutlineText}>📍 Pobierz GPS</Text>
                    )}
                  </TouchableOpacity>
                  {loadingLatitude != null && loadingLongitude != null ? (
                    <TouchableOpacity
                      style={[styles.sectionHeaderBtnOutline, { marginLeft: 8 }]}
                      onPress={handleClearLoadingGps}>
                      <Text style={styles.sectionHeaderBtnOutlineText}>Wyczyść</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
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
              <TouchableOpacity style={styles.modalCancelBtn} onPress={handleCancelLoadingEdit}>
                <Text style={styles.modalCancelText}>
                  {editingLoadingId ? 'Anuluj edycję' : 'Anuluj dodawanie załadunku'}
                </Text>
              </TouchableOpacity>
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
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitleInline} numberOfLines={2}>
              🚚 Rozładunki{prepMode ? ' · przygotowane' : ''}
            </Text>
            <TouchableOpacity
              style={[
                styles.sectionHeaderBtnPrimary,
                (busy || !tours.canAddMoreUnloadings) && styles.disabled,
              ]}
              onPress={() => void openCamera()}
              disabled={busy || !tours.canAddMoreUnloadings}>
              {busy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.sectionHeaderBtnPrimaryText}>Zeskanuj zlecenie</Text>
              )}
            </TouchableOpacity>
          </View>

          {tours.sortedUnloadings.map((order, index) => (
            <UnloadingCard
              key={order.id}
              index={index}
              total={tours.sortedUnloadings.length}
              order={order}
              tourId={workingTour.id}
              prepMode={prepMode}
              onArrived={() => tours.markArrived(order.id)}
              onSaveLiters={(liters) => tours.saveUnloadingLiters(order.id, liters)}
              onSaveDocumentation={(updates) => tours.updateUnloading(order.id, updates)}
              onCoordsResolved={(latitude, longitude) =>
                tours.updateUnloading(order.id, { latitude, longitude })
              }
              onEdit={() => openEditUnloadingModal(order)}
              onMoveUp={() => tours.moveUnloading(order.id, 'up')}
              onMoveDown={() => tours.moveUnloading(order.id, 'down')}
              onRemove={() => tours.removeUnloading(order.id)}
            />
          ))}

          {(tours.sortedUnloadings.length > 0 ||
            workingTour.loadings.some((l) => hasLoadingMapData(l))) && (
            <TourRouteMap
              unloadings={tours.sortedUnloadings}
              loadings={workingTour.loadings}
              onUnloadingCoordsResolved={(id, latitude, longitude) =>
                tours.updateUnloading(id, { latitude, longitude })
              }
            />
          )}
        </View>
      </>
    );
  };

  const renderPreparedTourStats = (tour: Tour) => (
    <PreparedTourStats
      tour={tour}
      showTankEdit={workingTour?.id === tour.id}
      TankEditButton={
        workingTour?.id === tour.id ? (
          <TankEditIconButton onPress={openTankEditModal} variant="onLight" inline />
        ) : null
      }
    />
  );

  return (
    <View style={styles.screen}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <View style={styles.topNav}>
        <TouchableOpacity
          style={[styles.navBtn, screen === 'active' && styles.navBtnActive]}
          onPress={goActiveScreen}>
          <Ionicons
            name="car-outline"
            size={18}
            color={screen === 'active' ? colors.navTextActive : colors.navText}
            style={styles.navIcon}
          />
          <Text style={[styles.navBtnText, screen === 'active' && styles.navBtnTextActive]}>
            Aktywna tura
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navBtn, screen === 'next' && styles.navBtnActive]}
          onPress={goNextScreen}>
          <Ionicons
            name="cube-outline"
            size={18}
            color={screen === 'next' ? colors.navTextActive : colors.navText}
            style={styles.navIcon}
          />
          <Text style={[styles.navBtnText, screen === 'next' && styles.navBtnTextActive]}>
            Kolejna tura
            {preparedTours.length > 0 ? ` (${preparedTours.length})` : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navBtn, screen === 'work-time' && styles.navBtnActive]}
          onPress={() => {
            navigateScreen('work-time');
            setDetailTourId(null);
          }}>
          <Ionicons
            name="timer-outline"
            size={18}
            color={screen === 'work-time' ? colors.navTextActive : colors.navText}
            style={styles.navIcon}
          />
          <Text style={[styles.navBtnText, screen === 'work-time' && styles.navBtnTextActive]}>
            Czas pracy
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.navBtn, screen === 'menu' && styles.navBtnActive]}
          onPress={() => navigateScreen('menu')}>
          <Ionicons
            name="menu-outline"
            size={18}
            color={screen === 'menu' ? colors.navTextActive : colors.navText}
            style={styles.navIcon}
          />
          <Text style={[styles.navBtnText, screen === 'menu' && styles.navBtnTextActive]}>Menu</Text>
        </TouchableOpacity>
      </View>

      {screen === 'menu' ? (
        <AppMenu
          archiveCount={tours.archivedTours.length}
          onOpenArchive={() => {
            navigateScreen('archive');
            setDetailTourId(null);
          }}
          onOpenFuelings={() => {
            navigateScreen('fueling');
            setDetailTourId(null);
          }}
        />
      ) : screen === 'work-time' ? (
        <WorkDaysScreen />
      ) : screen === 'fueling' ? (
        <FuelingsScreen />
      ) : (
        <View style={styles.flex}>
      {showActiveWorkspace && activeTour && (
        <StatusHeader
          tour={activeTour}
          tankLiters={tours.totalAvailable}
          plannedUnloadings={tours.totalPlannedUnloadings}
          totalUnloaded={tours.totalUnloaded}
          remainingLiters={tours.remainingLiters}
          remainingPlannedUnloadings={tours.remainingPlannedUnloadings}
          tankPlanDifference={tours.tankPlanDifference}
          onEditTankLiters={openTankEditModal}
          tankCorrected={tankCorrected}
        />
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          {screen === 'active' && !activeTour && preparedTours.length > 0 && (
            <View style={styles.emptyTour}>
              <Text style={styles.emptyTourTitle}>Brak aktywnej tury</Text>
              <Text style={styles.emptyTourText}>
                Masz {preparedTours.length}{' '}
                {preparedTours.length === 1 ? 'turę przygotowaną' : 'tury przygotowane'}. Aktywuj wybraną
                w zakładce „Kolejna tura”.
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={goNextScreen}>
                <Text style={styles.primaryBtnText}>Przejdź do Kolejna tura</Text>
              </TouchableOpacity>
            </View>
          )}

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

          {screen === 'next' && (
            <View style={styles.nextTourScreen}>
              {activeTour ? (
                <TouchableOpacity style={styles.nextAddTourBtn} onPress={handlePrepareTour}>
                  <Text style={styles.nextAddTourBtnText}>➕ Dodaj kolejną turę</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.nextTourHint}>
                  Najpierw rozpocznij aktywną turę w zakładce „Aktywna tura”.
                </Text>
              )}

              {preparedTours.length > 0 ? (
                <>
                  <Text style={styles.nextSectionTitle}>Przygotowane tury</Text>
                  {preparedTours.map((tour) => {
                    const expanded = expandedPreparedTourId === tour.id;
                    const isEditingThisTour = workingTour?.id === tour.id;

                    return (
                      <PreparedTourCard
                        key={tour.id}
                        tour={tour}
                        expanded={expanded}
                        canActivate={!activeTour}
                        onToggle={() => togglePreparedTour(tour.id)}
                        onRemove={() => handleRemovePreparedTour(tour.id)}
                        onActivate={() => handleActivatePreparedTour(tour.id)}>
                        {expanded && isEditingThisTour && workingTour ? (
                          <>
                            {renderPreparedTourStats(tour)}
                            {renderTourEditor(true)}
                          </>
                        ) : null}
                      </PreparedTourCard>
                    );
                  })}
                </>
              ) : (
                <View style={styles.nextEmptyBlock}>
                  <Text style={styles.nextEmptyTitle}>Brak tury przygotowanej</Text>
                  <Text style={styles.nextEmptyText}>
                    Przygotuj kolejną turę z wyprzedzeniem — zeskanuj zlecenia, zanim skończysz bieżącą
                    trasę.
                  </Text>
                </View>
              )}
            </View>
          )}

          {showActiveWorkspace && workingTour && (
            <>
              {renderTourEditor(false)}
              {canCancelActiveTour && (
                <TouchableOpacity style={styles.deletePreparedBtn} onPress={handleCancelActiveTour}>
                  <Text style={styles.deletePreparedBtnText}>✕ Anuluj dodawanie tury</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.completeTourBtn} onPress={handleCompleteTour}>
                <Text style={styles.completeTourBtnText}>✓ Zakończ turę i zapisz w archiwum</Text>
              </TouchableOpacity>
            </>
          )}

          {screen === 'archive' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitlePad}>📁 Archiwum Rozładunków</Text>
              {tours.archivedTours.length === 0 ? (
                <Text style={styles.emptyText}>Brak zakończonych tur.</Text>
              ) : (
                tours.archivedTours.map((tour) => (
                  <View key={tour.id} style={styles.archiveItem}>
                    <TouchableOpacity
                      style={styles.archiveItemMain}
                      onPress={() => {
                        setDetailTourId(tour.id);
                        navigateScreen('archive-detail');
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
                  if (!goBackScreen()) {
                    replaceScreen('archive');
                    setDetailTourId(null);
                  }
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

              <Text style={styles.timelineTitle}>🚚 Rozładunki</Text>
              {getSortedUnloadings(detailTour).length === 0 ? (
                <Text style={styles.emptyText}>Brak rozładunków.</Text>
              ) : (
                getSortedUnloadings(detailTour).map((order, index) => (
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
                ))
              )}

              <Text style={styles.timelineTitle}>Przebieg trasy</Text>
              {(getSortedUnloadings(detailTour).length > 0 ||
                detailTour.loadings.some((l) => hasLoadingMapData(l))) && (
                <TourRouteMap
                  unloadings={getSortedUnloadings(detailTour)}
                  loadings={detailTour.loadings}
                  variant="archive"
                />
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
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
        </View>
      )}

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
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.pdfModalTitle}>Generuję PDF</Text>
            <Text style={styles.pdfModalStatus}>{pdfExportStatus ?? 'Proszę czekać…'}</Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function AuthGate() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAppStyles(colors), [colors]);
  const { status, hasAppAccess, accessLoading } = useAuth();

  if (status === 'needs_config') {
    return <FirebaseSetupScreen />;
  }

  if (status === 'loading' || (status === 'signed_in' && accessLoading && !hasAppAccess)) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingLabel, { color: colors.text }]}>Logowanie…</Text>
      </View>
    );
  }

  if (status === 'signed_out') {
    return <LoginScreen />;
  }

  if (!hasAppAccess) {
    return <AccessDeniedScreen />;
  }

  return <AppContent />;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppThemeProvider>
        <AuthProvider>
          <AuthGate />
        </AuthProvider>
      </AppThemeProvider>
    </AppErrorBoundary>
  );
}

