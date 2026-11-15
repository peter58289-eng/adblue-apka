import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { DocumentationSection } from './DocumentationSection';
import { useAppTheme } from '../contexts/AppThemeContext';
import { useWorkDays } from '../hooks/use-work-days';
import { createWorkDayStyles } from '../styles/work-day-styles';
import { WorkDay, isWorkDayNoteOnly, isWorkDayOccupied } from '../types/work-day';
import { exportWorkDaysPdf, type WorkDaysPdfScope } from '../utils/work-days-pdf';
import {
  ackWorkTimePdfReminder,
  previousWeekRange,
  shouldShowMondayWorkPdfReminder,
} from '../utils/work-time-archive-storage';
import {
  BIWEEKLY_DRIVING_LIMIT_MINUTES,
  biweeklyDrivingMinutes,
  biweeklyDrivingMinutesThroughDate,
  biweeklyRange,
  buildDetailedWorkStats,
  dayDistanceKm,
  formatDatePL,
  formatMinutesAsDecimalHours,
  formatMinutesAsDuration,
  monthRange,
  normalizeClockTime,
  todayIsoDate,
  weekRange,
} from '../utils/work-days-storage';

type Draft = {
  dailyPause: string;
  startPlace: string;
  startTime: string;
  startKm: string;
  endPlace: string;
  endTime: string;
  endKm: string;
  dailyDriving: string;
  workTime1: string;
};

function toDraft(day: WorkDay): Draft {
  return {
    dailyPause: normalizeClockTime(day.dailyPause),
    startPlace: day.startPlace.address,
    startTime: normalizeClockTime(day.startTime),
    startKm: day.startOdometerKm,
    endPlace: day.endPlace.address,
    endTime: normalizeClockTime(day.endTime),
    endKm: day.endOdometerKm,
    dailyDriving: normalizeClockTime(day.dailyDriving),
    workTime1: normalizeClockTime(day.workTime1 || day.workSum),
  };
}

function onDotTime(value: string): string {
  return value.replace(/:/g, '.');
}

async function captureAddress(): Promise<string | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    Alert.alert('Lokalizacja', 'Brak uprawnień do GPS.');
    return null;
  }
  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  const { latitude, longitude } = position.coords;
  try {
    const places = await Location.reverseGeocodeAsync({ latitude, longitude });
    const p = places[0];
    if (p) {
      const parts = [p.street, p.streetNumber, p.postalCode, p.city || p.subregion]
        .filter(Boolean)
        .join(' ');
      if (parts.trim()) return parts.trim();
    }
  } catch {
    // fallback
  }
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

function monthMatrix(year: number, monthIndex: number): (string | null)[] {
  const first = new Date(year, monthIndex, 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push(`${year}-${mm}-${dd}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function weekdayName(isoDate: string): string {
  const names = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So'];
  const [y, m, d] = isoDate.split('-').map(Number);
  return names[new Date(y, m - 1, d).getDay()] ?? '';
}

export function WorkDaysScreen() {
  const { colors, mode } = useAppTheme();
  const styles = useMemo(() => createWorkDayStyles(colors, mode), [colors, mode]);
  const workDays = useWorkDays();

  const today = todayIsoDate();
  const currentWeek = useMemo(() => weekRange(today), [today]);

  const [selectedDate, setSelectedDate] = useState(today);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [previewDate, setPreviewDate] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [monthCursor, setMonthCursor] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return { year: y, month: m - 1 };
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dayId, setDayId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [isFreshAdd, setIsFreshAdd] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [gpsBusy, setGpsBusy] = useState<'start' | 'end' | null>(null);
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [showPeriodSearch, setShowPeriodSearch] = useState(false);
  const [listFrom, setListFrom] = useState(currentWeek.from);
  const [listTo, setListTo] = useState(currentWeek.to);
  const [listMode, setListMode] = useState<'week' | 'custom'>('week');
  const [periodFromInput, setPeriodFromInput] = useState(currentWeek.from);
  const [periodToInput, setPeriodToInput] = useState(currentWeek.to);
  const [mainTab, setMainTab] = useState<'days' | 'history' | 'stats'>('days');
  const [statsFrom, setStatsFrom] = useState(() => monthRange(today).from);
  const [statsTo, setStatsTo] = useState(() => monthRange(today).to);
  const [historyFrom, setHistoryFrom] = useState(() => monthRange(today).from);
  const [historyTo, setHistoryTo] = useState(() => monthRange(today).to);
  const [historyQuery, setHistoryQuery] = useState('');
  const mondayReminderShownRef = useRef(false);

  const selectedDay = dayId ? workDays.getDay(dayId) : workDays.getDayByDate(selectedDate);

  useEffect(() => {
    if (!editing || !selectedDay) return;
    setDayId(selectedDay.id);
    setDraft(toDraft(selectedDay));
  }, [editing, selectedDay?.id, selectedDay?.updatedAt]);

  const occupiedDates = useMemo(() => {
    const set = new Set<string>();
    for (const d of workDays.days) {
      if (isWorkDayOccupied(d) && !isWorkDayNoteOnly(d)) set.add(d.date);
    }
    return set;
  }, [workDays.days]);

  const noteOnlyDates = useMemo(() => {
    const set = new Set<string>();
    for (const d of workDays.days) {
      if (isWorkDayNoteOnly(d)) set.add(d.date);
    }
    return set;
  }, [workDays.days]);

  const listedDays = useMemo(() => {
    const from = listFrom <= listTo ? listFrom : listTo;
    const to = listFrom <= listTo ? listTo : listFrom;
    return workDays.days
      .filter((d) => isWorkDayOccupied(d) && d.date >= from && d.date <= to)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [workDays.days, listFrom, listTo]);

  const biRefDate = expandedDate ?? selectedDate;
  const biMinutes = biweeklyDrivingMinutes(workDays.days, biRefDate);
  const biRange = biweeklyRange(biRefDate);
  const biOver = biMinutes > BIWEEKLY_DRIVING_LIMIT_MINUTES;

  const cells = useMemo(
    () => monthMatrix(monthCursor.year, monthCursor.month),
    [monthCursor.year, monthCursor.month],
  );

  const monthLabel = useMemo(() => {
    const names = [
      'Styczeń',
      'Luty',
      'Marzec',
      'Kwiecień',
      'Maj',
      'Czerwiec',
      'Lipiec',
      'Sierpień',
      'Wrzesień',
      'Październik',
      'Listopad',
      'Grudzień',
    ];
    return `${names[monthCursor.month]} ${monthCursor.year}`;
  }, [monthCursor]);

  const listLabel =
    listMode === 'week'
      ? `Bieżący tydzień · ${currentWeek.label}`
      : `Okres · ${formatDatePL(listFrom)} – ${formatDatePL(listTo)}`;

  const shiftMonth = (delta: number) => {
    setMonthCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const openDayForEdit = async (iso: string, asFreshAdd = false) => {
    const existing = workDays.days.find((d) => d.date === iso);
    const day = await workDays.upsertDayForDate(iso);
    setSelectedDate(iso);
    setDayId(day.id);
    setDraft(toDraft(day));
    setExpandedDate(iso);
    setEditing(true);
    setPreviewDate(null);
    setIsFreshAdd(asFreshAdd && (!existing || !isWorkDayOccupied(existing)));
  };

  const handleAdd = () => {
    void (async () => {
      setAdding(true);
      try {
        await openDayForEdit(selectedDate, true);
      } finally {
        setAdding(false);
      }
    })();
  };

  const closeEditor = () => {
    setExpandedDate(null);
    setEditing(false);
    setDraft(null);
    setDayId(null);
    setIsFreshAdd(false);
  };

  const cancelEditor = () => {
    void (async () => {
      const id = dayId;
      const fresh = isFreshAdd;
      closeEditor();
      if (fresh && id) {
        const day = workDays.getDay(id);
        if (day && !isWorkDayOccupied(day)) {
          await workDays.removeDay(id);
        }
      }
    })();
  };

  const selectDate = (iso: string) => {
    setSelectedDate(iso);
    setExpandedDate(null);
    setEditing(false);
    setDraft(null);
    setDayId(null);
    if (occupiedDates.has(iso) || noteOnlyDates.has(iso)) {
      setPreviewDate(iso);
      // Dopasuj listę „Dni pracy” do tygodnia wybranej daty, żeby wpis był widoczny
      const wr = weekRange(iso);
      setListFrom(wr.from);
      setListTo(wr.to);
      setListMode(iso >= currentWeek.from && iso <= currentWeek.to ? 'week' : 'custom');
      return;
    }
    setPreviewDate(null);
  };

  const openHistoryDay = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    setMonthCursor({ year: y, month: m - 1 });
    setMainTab('days');
    selectDate(iso);
  };

  const handleExpandDay = (iso: string) => {
    setSelectedDate(iso);
    setEditing(false);
    setDraft(null);
    setDayId(null);
    setExpandedDate(null);
    setPreviewDate((prev) => (prev === iso ? null : iso));
  };

  const handleEditDay = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    setMonthCursor({ year: y, month: m - 1 });
    setSelectedDate(iso);
    setMainTab('days');
    setPreviewDate(null);
    void openDayForEdit(iso, false);
  };

  const confirmDeleteDay = (day: WorkDay) => {
    Alert.alert('Usuń dzień', `Usunąć wpis z ${formatDatePL(day.date)}?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await workDays.removeDay(day.id);
            if (dayId === day.id) {
              setDayId(null);
              setDraft(null);
              setExpandedDate(null);
              setEditing(false);
            }
            if (previewDate === day.date) setPreviewDate(null);
          })();
        },
      },
    ]);
  };

  const applyPeriodSearch = () => {
    const from = periodFromInput.trim();
    const to = periodToInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      Alert.alert('Okres', 'Podaj daty w formacie RRRR-MM-DD.');
      return;
    }
    setListFrom(from);
    setListTo(to);
    setListMode('custom');
    setShowPeriodSearch(false);
  };

  const resetToCurrentWeek = () => {
    setListFrom(currentWeek.from);
    setListTo(currentWeek.to);
    setListMode('week');
    setPeriodFromInput(currentWeek.from);
    setPeriodToInput(currentWeek.to);
    setShowPeriodSearch(false);
  };

  const saveDraft = async () => {
    if (!dayId || !draft) return;
    setSaving(true);
    try {
      const workTime1 = onDotTime(draft.workTime1.trim());
      await workDays.updateDay(dayId, {
        dailyPause: onDotTime(draft.dailyPause.trim()),
        startTime: onDotTime(draft.startTime.trim()),
        startOdometerKm: draft.startKm.trim(),
        startPlace: { address: draft.startPlace.trim(), country: '' },
        endTime: onDotTime(draft.endTime.trim()),
        endOdometerKm: draft.endKm.trim(),
        endPlace: { address: draft.endPlace.trim(), country: '' },
        dailyDriving: onDotTime(draft.dailyDriving.trim()),
        workTime1,
        workTime2: '',
        workSum: workTime1,
      });
      // Po zapisie zawsze zwiń formularz
      closeEditor();
      setPreviewDate(selectedDate);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    if (!dayId) return;
    const day = workDays.getDay(dayId);
    if (day) confirmDeleteDay(day);
  };

  const handleExport = (scope: WorkDaysPdfScope) => {
    setExporting(true);
    void (async () => {
      try {
        await exportWorkDaysPdf(workDays.days, scope, selectedDate, customFrom, customTo);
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

  const maybeShowMondayPdfReminder = () => {
    if (mondayReminderShownRef.current) return;
    if (draft?.startTime?.trim()) return;
    void (async () => {
      const show = await shouldShowMondayWorkPdfReminder();
      if (!show || mondayReminderShownRef.current) return;
      mondayReminderShownRef.current = true;
      const prev = previousWeekRange(today);
      Alert.alert(
        'PDF czasu pracy',
        `Poniedziałek — wygeneruj PDF za ostatni tydzień (${formatDatePL(prev.from)} – ${formatDatePL(prev.to)}) i zapisz do archiwum.`,
        [
          {
            text: 'Później',
            style: 'cancel',
          },
          {
            text: 'Już zrobiłem',
            onPress: () => {
              void ackWorkTimePdfReminder(weekRange(today).from);
            },
          },
          {
            text: 'Generuj PDF',
            onPress: () => {
              void (async () => {
                setExporting(true);
                try {
                  // dataRef w środku poprzedniego tygodnia → weeklyStats bierze ten tydzień
                  await exportWorkDaysPdf(workDays.days, 'week', prev.from, undefined, undefined);
                  await ackWorkTimePdfReminder(weekRange(today).from);
                } catch (error) {
                  Alert.alert(
                    'PDF',
                    error instanceof Error ? error.message : 'Nie udało się wygenerować PDF.',
                  );
                  mondayReminderShownRef.current = false;
                } finally {
                  setExporting(false);
                }
              })();
            },
          },
        ],
      );
    })();
  };

  const fillGps = (kind: 'start' | 'end') => {
    setGpsBusy(kind);
    void (async () => {
      try {
        const address = await captureAddress();
        if (address && draft) {
          setDraft({
            ...draft,
            ...(kind === 'start' ? { startPlace: address } : { endPlace: address }),
          });
        }
      } finally {
        setGpsBusy(null);
      }
    })();
  };

  const renderDayPreviewDetails = (day: WorkDay) => {
    const km = dayDistanceKm(day);
    const biThrough = biweeklyDrivingMinutesThroughDate(workDays.days, day.date);
    return (
      <View style={styles.dayPreviewBox}>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>🛏️ Pauza: </Text>
          {day.dailyPause || '—'}
        </Text>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>🟢 Start: </Text>
          {day.startTime || '—'}
          {day.startOdometerKm ? ` · ${day.startOdometerKm} km` : ''}
        </Text>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>📍 Miejsce start: </Text>
          {day.startPlace.address || '—'}
        </Text>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>🔴 Koniec: </Text>
          {day.endTime || '—'}
          {day.endOdometerKm ? ` · ${day.endOdometerKm} km` : ''}
        </Text>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>🏁 Miejsce koniec: </Text>
          {day.endPlace.address || '—'}
        </Text>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>🛠️ Praca: </Text>
          {day.workTime1 || day.workSum || '—'}
          <Text style={styles.metaMuted}> · </Text>
          <Text style={styles.previewLabel}>🚛 Jazda: </Text>
          {day.dailyDriving || '—'}
          {km != null ? (
            <>
              <Text style={styles.metaMuted}> · </Text>
              <Text style={styles.previewLabel}>Km: </Text>
              {km.toLocaleString('pl-PL')}
            </>
          ) : null}
        </Text>
        <Text style={styles.previewLine}>
          <Text style={styles.previewLabel}>II (2 tyg. narastająco): </Text>
          {formatMinutesAsDuration(biThrough)}
        </Text>
        <DocumentationSection
          tourId={day.id}
          storagePrefix="workday"
          note={day.note}
          photos={day.photos}
          allowVideo
          allowPdf
          embedded
          onSave={async (updates) => {
            await workDays.updateDay(day.id, {
              note: updates.note,
              photos: updates.photos,
            });
          }}
        />
      </View>
    );
  };

  const renderDayForm = () => {
    if (!draft) return null;
    return (
      <View>
        <Text style={styles.hint}>Czasy wpisuj po kropce, np. 7.50 · 5.25</Text>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>🛏️ Pauza dobowa (przed rozpoczęciem)</Text>
          <TextInput
            style={styles.input}
            value={draft.dailyPause}
            onChangeText={(v) => setDraft({ ...draft, dailyPause: onDotTime(v) })}
            placeholder="np. 11.00"
            placeholderTextColor={colors.placeholder}
            keyboardType="numbers-and-punctuation"
          />
        </View>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>📍 Miejsce rozpoczęcia</Text>
          <View style={styles.placeRow}>
            <TextInput
              style={[styles.input, styles.placeInput]}
              value={draft.startPlace}
              onChangeText={(startPlace) => setDraft({ ...draft, startPlace })}
              placeholder="Adres / miejsce"
              placeholderTextColor={colors.placeholder}
            />
            <TouchableOpacity
              style={[styles.gpsMini, gpsBusy === 'start' && { opacity: 0.6 }]}
              disabled={gpsBusy != null}
              onPress={() => fillGps('start')}>
              {gpsBusy === 'start' ? (
                <ActivityIndicator size="small" />
              ) : (
                <Text style={styles.gpsMiniText}>GPS</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>🟢 Rozpoczęcie pracy (godzina + km)</Text>
          <View style={styles.row}>
            <View style={[styles.formGroup, styles.half]}>
              <TextInput
                style={styles.input}
                value={draft.startTime}
                onChangeText={(v) => setDraft({ ...draft, startTime: onDotTime(v) })}
                onFocus={maybeShowMondayPdfReminder}
                placeholder="7.50"
                placeholderTextColor={colors.placeholder}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <View style={[styles.formGroup, styles.half]}>
              <TextInput
                style={styles.input}
                value={draft.startKm}
                onChangeText={(startKm) => setDraft({ ...draft, startKm })}
                placeholder="km start"
                placeholderTextColor={colors.placeholder}
                keyboardType="number-pad"
              />
            </View>
          </View>
        </View>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>🏁 Miejsce zakończenia</Text>
          <View style={styles.placeRow}>
            <TextInput
              style={[styles.input, styles.placeInput]}
              value={draft.endPlace}
              onChangeText={(endPlace) => setDraft({ ...draft, endPlace })}
              placeholder="Adres / miejsce"
              placeholderTextColor={colors.placeholder}
            />
            <TouchableOpacity
              style={[styles.gpsMini, gpsBusy === 'end' && { opacity: 0.6 }]}
              disabled={gpsBusy != null}
              onPress={() => fillGps('end')}>
              {gpsBusy === 'end' ? (
                <ActivityIndicator size="small" />
              ) : (
                <Text style={styles.gpsMiniText}>GPS</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>🔴 Koniec pracy (godzina + km)</Text>
          <View style={styles.row}>
            <View style={[styles.formGroup, styles.half]}>
              <TextInput
                style={styles.input}
                value={draft.endTime}
                onChangeText={(v) => setDraft({ ...draft, endTime: onDotTime(v) })}
                placeholder="16.30"
                placeholderTextColor={colors.placeholder}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <View style={[styles.formGroup, styles.half]}>
              <TextInput
                style={styles.input}
                value={draft.endKm}
                onChangeText={(endKm) => setDraft({ ...draft, endKm })}
                placeholder="km koniec"
                placeholderTextColor={colors.placeholder}
                keyboardType="number-pad"
              />
            </View>
          </View>
          {(() => {
            const fakeDay = {
              startOdometerKm: draft.startKm,
              endOdometerKm: draft.endKm,
            } as WorkDay;
            const km = dayDistanceKm(fakeDay);
            return km != null ? (
              <Text style={styles.hint}>Dystans dnia: {km.toLocaleString('pl-PL')} km</Text>
            ) : null;
          })()}
        </View>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>🚛 Czas jazdy</Text>
          <TextInput
            style={styles.input}
            value={draft.dailyDriving}
            onChangeText={(v) => setDraft({ ...draft, dailyDriving: onDotTime(v) })}
            placeholder="np. 8.30"
            placeholderTextColor={colors.placeholder}
            keyboardType="numbers-and-punctuation"
          />
        </View>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>🛠️ Czas pracy</Text>
          <TextInput
            style={styles.input}
            value={draft.workTime1}
            onChangeText={(v) => setDraft({ ...draft, workTime1: onDotTime(v) })}
            placeholder="np. 5.25"
            placeholderTextColor={colors.placeholder}
            keyboardType="numbers-and-punctuation"
          />
        </View>

        {dayId ? (
          <DocumentationSection
            tourId={dayId}
            storagePrefix="workday"
            note={selectedDay?.note}
            photos={selectedDay?.photos}
            allowVideo
            allowPdf
            embedded
            onSave={async (updates) => {
              await workDays.updateDay(dayId, {
                note: updates.note,
                photos: updates.photos,
              });
            }}
          />
        ) : null}

        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.cancelBtn} onPress={cancelEditor}>
            <Text style={styles.cancelBtnText}>Anuluj</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={() => void saveDraft()}>
            <Text style={styles.saveBtnText}>{saving ? 'Zapis…' : 'Zapisz'}</Text>
          </TouchableOpacity>
          {!isFreshAdd ? (
            <TouchableOpacity style={styles.deleteBtn} onPress={confirmDelete}>
              <Text style={styles.deleteBtnText}>Usuń</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  if (!workDays.ready) {
    return (
      <View style={[styles.wrap, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const showEditorUnderCalendar = editing && !!draft;
  const calendarPreviewDay =
    !showEditorUnderCalendar && previewDate
      ? workDays.days.find((d) => d.date === previewDate && isWorkDayOccupied(d)) ?? null
      : null;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Czas pracy</Text>
          <TouchableOpacity
            style={[styles.addBtn, adding && { opacity: 0.6 }]}
            disabled={adding}
            onPress={handleAdd}>
            {adding ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <>
                <Ionicons name="add" size={16} color={colors.textInverse} />
                <Text style={styles.addBtnText}>Dodaj</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
        <Text style={styles.subtitle}>Data zaznaczona: {formatDatePL(selectedDate)}</Text>
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, mainTab === 'days' && styles.tabBtnActive]}
            onPress={() => setMainTab('days')}>
            <Text style={[styles.tabBtnText, mainTab === 'days' && styles.tabBtnTextActive]}>
              Dni
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, mainTab === 'history' && styles.tabBtnActive]}
            onPress={() => setMainTab('history')}>
            <Text style={[styles.tabBtnText, mainTab === 'history' && styles.tabBtnTextActive]}>
              Historia
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, mainTab === 'stats' && styles.tabBtnActive]}
            onPress={() => setMainTab('stats')}>
            <Text style={[styles.tabBtnText, mainTab === 'stats' && styles.tabBtnTextActive]}>
              Statystyki
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {mainTab === 'stats' ? (
          <StatsPanel
            styles={styles}
            colors={colors}
            days={workDays.days}
            statsFrom={statsFrom}
            statsTo={statsTo}
            setStatsFrom={setStatsFrom}
            setStatsTo={setStatsTo}
            today={today}
          />
        ) : mainTab === 'history' ? (
          <HistoryPanel
            styles={styles}
            colors={colors}
            days={workDays.days}
            historyFrom={historyFrom}
            historyTo={historyTo}
            setHistoryFrom={setHistoryFrom}
            setHistoryTo={setHistoryTo}
            historyQuery={historyQuery}
            setHistoryQuery={setHistoryQuery}
            previewDate={previewDate}
            onTogglePreview={handleExpandDay}
            onEdit={handleEditDay}
            onDelete={confirmDeleteDay}
            onOpenInCalendar={openHistoryDay}
            renderPreview={renderDayPreviewDetails}
            today={today}
          />
        ) : (
          <>
        <View style={styles.biweekBox}>
          <Text style={styles.biweekTitle}>II · Dwutygodniowy czas jazdy (561/2006)</Text>
          <Text style={[styles.biweekValue, biOver && styles.biweekWarn]}>
            {formatMinutesAsDuration(biMinutes)}
          </Text>
          <Text style={[styles.biweekHint, biOver && styles.biweekWarn]}>
            {biRange.label} · limit 90 h
            {biOver
              ? ` · przekroczono o ${formatMinutesAsDecimalHours(biMinutes - BIWEEKLY_DRIVING_LIMIT_MINUTES)} h`
              : ` · pozostało ${formatMinutesAsDecimalHours(BIWEEKLY_DRIVING_LIMIT_MINUTES - biMinutes)} h`}
          </Text>
        </View>

        <Text style={styles.sectionLabel}>Kalendarz</Text>
        <View style={styles.calendarCard}>
          <View style={styles.calendarNav}>
            <TouchableOpacity style={styles.calendarNavBtn} onPress={() => shiftMonth(-1)}>
              <Text style={styles.calendarNavText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.calendarMonth}>{monthLabel}</Text>
            <TouchableOpacity style={styles.calendarNavBtn} onPress={() => shiftMonth(1)}>
              <Text style={styles.calendarNavText}>›</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.weekHeader}>
            {['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map((d) => (
              <View key={d} style={styles.weekHeaderCell}>
                <Text style={styles.weekHeaderText}>{d}</Text>
              </View>
            ))}
          </View>
          <View style={styles.calendarGrid}>
            {cells.map((iso, idx) => {
              if (!iso) return <View key={`e-${idx}`} style={styles.dayCell} />;
              const dayNum = Number(iso.slice(8));
              const isWork = occupiedDates.has(iso);
              const isNoteOnly = noteOnlyDates.has(iso);
              return (
                <TouchableOpacity key={iso} style={styles.dayCell} onPress={() => selectDate(iso)}>
                  <View
                    style={[
                      styles.dayCellInner,
                      isWork
                        ? styles.dayCellWork
                        : isNoteOnly
                          ? styles.dayCellNote
                          : styles.dayCellFree,
                      iso === today && styles.dayCellToday,
                      iso === selectedDate && styles.dayCellSelected,
                    ]}>
                    <Text
                      style={[
                        styles.dayCellNum,
                        isWork && styles.dayCellNumWork,
                        isNoteOnly && styles.dayCellNumNote,
                      ]}>
                      {dayNum}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotWork]} />
              <Text style={styles.legendText}>Praca</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotNote]} />
              <Text style={styles.legendText}>Notatka</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotFree]} />
              <Text style={styles.legendText}>Wolne</Text>
            </View>
          </View>
        </View>

        {showEditorUnderCalendar ? (
          <View style={styles.editorCard}>
            <Text style={styles.editorTitle}>
              {isFreshAdd ? 'Dodawanie' : 'Edycja'} · {formatDatePL(selectedDate)} ·{' '}
              {weekdayName(selectedDate)}
            </Text>
            {renderDayForm()}
          </View>
        ) : calendarPreviewDay ? (
          <View style={styles.editorCard}>
            <View style={styles.dayRowHeader}>
              <Text style={styles.editorTitle}>
                Podgląd · {formatDatePL(calendarPreviewDay.date)} ·{' '}
                {weekdayName(calendarPreviewDay.date)}
              </Text>
            </View>
            {renderDayPreviewDetails(calendarPreviewDay)}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setPreviewDate(null)}>
                <Text style={styles.cancelBtnText}>Zamknij</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={() => handleEditDay(calendarPreviewDay.date)}>
                <Text style={styles.saveBtnText}>Edytuj</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.selectedDayHint}>
            <Text style={styles.selectedDayHintText}>
              {formatDatePL(selectedDate)} · {weekdayName(selectedDate)} — brak wpisu. Naciśnij
              Dodaj, aby uzupełnić ten dzień.
            </Text>
          </View>
        )}

        <View style={styles.listCard}>
          <View style={styles.listHeader}>
            <Text style={styles.listHeaderTitle}>Dni pracy</Text>
            <Text style={styles.listHeaderSub}>{listLabel}</Text>
          </View>
          <View style={styles.periodSearch}>
            <View style={styles.row}>
              <TouchableOpacity
                style={styles.periodToggle}
                onPress={() => setShowPeriodSearch((v) => !v)}>
                <Text style={styles.periodToggleText}>
                  {showPeriodSearch ? 'Ukryj okres' : 'Wyszukaj okres'}
                </Text>
              </TouchableOpacity>
              {listMode === 'custom' ? (
                <TouchableOpacity style={styles.periodToggle} onPress={resetToCurrentWeek}>
                  <Text style={styles.periodToggleText}>Bieżący tydzień</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {showPeriodSearch ? (
              <>
                <View style={styles.row}>
                  <View style={[styles.formGroup, styles.half]}>
                    <Text style={styles.label}>Od</Text>
                    <TextInput
                      style={styles.input}
                      value={periodFromInput}
                      onChangeText={setPeriodFromInput}
                      placeholder="RRRR-MM-DD"
                      placeholderTextColor={colors.placeholder}
                    />
                  </View>
                  <View style={[styles.formGroup, styles.half]}>
                    <Text style={styles.label}>Do</Text>
                    <TextInput
                      style={styles.input}
                      value={periodToInput}
                      onChangeText={setPeriodToInput}
                      placeholder="RRRR-MM-DD"
                      placeholderTextColor={colors.placeholder}
                    />
                  </View>
                </View>
                <TouchableOpacity style={styles.saveBtn} onPress={applyPeriodSearch}>
                  <Text style={styles.saveBtnText}>Pokaż okres</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>

          {listedDays.length === 0 ? (
            <Text style={styles.emptyHint}>Brak dni — naciśnij Dodaj.</Text>
          ) : (
            listedDays.map((day) => {
              const openPreview = previewDate === day.date && !(expandedDate === day.date && editing);
              const km = dayDistanceKm(day);
              const p1 = day.workTime1 || day.workSum || '—';
              return (
                <View key={day.id} style={styles.dayRow}>
                  <View style={styles.daySummary}>
                    <Text style={styles.dayRowDate}>
                      {formatDatePL(day.date)} · {weekdayName(day.date)}
                    </Text>
                    <Text style={styles.daySummaryBottom} numberOfLines={2}>
                      <Text style={styles.metaStartEnd}>
                        Rozpoczęcie Pracy {day.startTime || '—'} · Koniec pracy {day.endTime || '—'}
                      </Text>
                    </Text>
                    <Text style={styles.daySummaryBottom} numberOfLines={2}>
                      <Text style={styles.metaWork}>P {p1}</Text>
                      <Text style={styles.metaMuted}> · </Text>
                      <Text style={styles.metaDrive}>
                        J {day.dailyDriving || '—'}
                      </Text>
                      {km != null ? (
                        <Text style={styles.metaKm}> · {km.toLocaleString('pl-PL')} km</Text>
                      ) : (
                        <Text style={styles.metaMuted}> · — km</Text>
                      )}
                    </Text>
                  </View>

                  <View style={styles.dayActions}>
                    <View style={styles.dayActionsLeft}>
                      <TouchableOpacity
                        style={[
                          styles.actionBtn,
                          styles.actionBtnExpand,
                          openPreview && styles.actionBtnActive,
                        ]}
                        onPress={() => handleExpandDay(day.date)}>
                        <Text style={[styles.actionBtnText, styles.actionBtnTextExpand]}>
                          {openPreview ? 'Zwiń' : 'Rozwiń'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.actionBtnEdit]}
                        onPress={() => handleEditDay(day.date)}>
                        <Text style={[styles.actionBtnText, styles.actionBtnTextEdit]}>Edytuj</Text>
                      </TouchableOpacity>
                    </View>
                    <TouchableOpacity
                      style={styles.actionBtnDeleteIcon}
                      onPress={() => confirmDeleteDay(day)}
                      accessibilityLabel="Usuń dzień"
                      hitSlop={8}>
                      <Text style={styles.actionBtnDeleteIconGlyph}>🗑</Text>
                    </TouchableOpacity>
                  </View>

                  {openPreview ? renderDayPreviewDetails(day) : null}
                </View>
              );
            })
          )}
        </View>

        <View style={styles.pdfCard}>
          <Text style={styles.sectionLabel}>PDF — dowolny okres</Text>
          <View style={styles.row}>
            <View style={[styles.formGroup, styles.half]}>
              <Text style={styles.label}>Od</Text>
              <TextInput
                style={styles.input}
                value={customFrom}
                onChangeText={setCustomFrom}
                placeholder="RRRR-MM-DD"
                placeholderTextColor={colors.placeholder}
              />
            </View>
            <View style={[styles.formGroup, styles.half]}>
              <Text style={styles.label}>Do</Text>
              <TextInput
                style={styles.input}
                value={customTo}
                onChangeText={setCustomTo}
                placeholder="RRRR-MM-DD"
                placeholderTextColor={colors.placeholder}
              />
            </View>
          </View>
          <View style={styles.pdfRow}>
            {(
              [
                ['custom', 'Okres'],
                ['day', 'Dzień'],
                ['week', 'Tydzień'],
                ['month', 'Miesiąc'],
                ['biweek', '2 tyg.'],
              ] as const
            ).map(([scope, label]) => (
              <TouchableOpacity
                key={scope}
                style={[styles.pdfBtn, exporting && styles.pdfBtnDisabled]}
                disabled={exporting}
                onPress={() => handleExport(scope)}>
                <Text style={styles.pdfBtnText}>{exporting ? '…' : label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function HistoryPanel({
  styles,
  colors,
  days,
  historyFrom,
  historyTo,
  setHistoryFrom,
  setHistoryTo,
  historyQuery,
  setHistoryQuery,
  previewDate,
  onTogglePreview,
  onEdit,
  onDelete,
  onOpenInCalendar,
  renderPreview,
  today,
}: {
  styles: ReturnType<typeof createWorkDayStyles>;
  colors: { placeholder: string; textMuted: string };
  days: WorkDay[];
  historyFrom: string;
  historyTo: string;
  setHistoryFrom: (v: string) => void;
  setHistoryTo: (v: string) => void;
  historyQuery: string;
  setHistoryQuery: (v: string) => void;
  previewDate: string | null;
  onTogglePreview: (iso: string) => void;
  onEdit: (iso: string) => void;
  onDelete: (day: WorkDay) => void;
  onOpenInCalendar: (iso: string) => void;
  renderPreview: (day: WorkDay) => ReactNode;
  today: string;
}) {
  const occupied = useMemo(
    () => days.filter(isWorkDayOccupied).sort((a, b) => b.date.localeCompare(a.date)),
    [days],
  );

  const applyPreset = (kind: 'week' | 'prevWeek' | 'month' | 'prevMonth' | 'all') => {
    if (kind === 'week') {
      const r = weekRange(today);
      setHistoryFrom(r.from);
      setHistoryTo(r.to);
      return;
    }
    if (kind === 'prevWeek') {
      const r = previousWeekRange(today);
      setHistoryFrom(r.from);
      setHistoryTo(r.to);
      return;
    }
    if (kind === 'month') {
      const r = monthRange(today);
      setHistoryFrom(r.from);
      setHistoryTo(r.to);
      return;
    }
    if (kind === 'prevMonth') {
      const [y, m] = today.split('-').map(Number);
      const prev = new Date(y, m - 2, 1);
      const iso = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-01`;
      const r = monthRange(iso);
      setHistoryFrom(r.from);
      setHistoryTo(r.to);
      return;
    }
    if (occupied.length === 0) {
      const r = monthRange(today);
      setHistoryFrom(r.from);
      setHistoryTo(r.to);
      return;
    }
    setHistoryFrom(occupied[occupied.length - 1].date);
    setHistoryTo(occupied[0].date);
  };

  const filtered = useMemo(() => {
    const from = historyFrom <= historyTo ? historyFrom : historyTo;
    const to = historyFrom <= historyTo ? historyTo : historyFrom;
    const q = historyQuery.trim().toLowerCase();
    return occupied.filter((d) => {
      if (d.date < from || d.date > to) return false;
      if (!q) return true;
      const hay = [
        d.note || '',
        d.startPlace.address,
        d.endPlace.address,
        d.vehicleRegistration,
        d.trailerRegistration,
        d.startTime,
        d.endTime,
        d.dailyDriving,
        d.workTime1 || d.workSum,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [occupied, historyFrom, historyTo, historyQuery]);

  return (
    <View>
      <Text style={styles.sectionLabel}>Wyszukiwarka historii</Text>
      <Text style={styles.hint}>
        Przeglądaj wcześniejsze dni pracy — zakres dat + opcjonalne słowo (miejsce, notatka…).
      </Text>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('week')}>
          <Text style={styles.periodToggleText}>Tydzień</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('prevWeek')}>
          <Text style={styles.periodToggleText}>Poprz. tyg.</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('month')}>
          <Text style={styles.periodToggleText}>Miesiąc</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('prevMonth')}>
          <Text style={styles.periodToggleText}>Poprz. mies.</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('all')}>
          <Text style={styles.periodToggleText}>Wszystko</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.row, { marginTop: 8 }]}>
        <View style={[styles.formGroup, styles.half]}>
          <Text style={styles.label}>Od</Text>
          <TextInput
            style={styles.input}
            value={historyFrom}
            onChangeText={setHistoryFrom}
            placeholder="RRRR-MM-DD"
            placeholderTextColor={colors.placeholder}
          />
        </View>
        <View style={[styles.formGroup, styles.half]}>
          <Text style={styles.label}>Do</Text>
          <TextInput
            style={styles.input}
            value={historyTo}
            onChangeText={setHistoryTo}
            placeholder="RRRR-MM-DD"
            placeholderTextColor={colors.placeholder}
          />
        </View>
      </View>
      <View style={styles.formGroup}>
        <Text style={styles.label}>Szukaj w treści</Text>
        <TextInput
          style={styles.input}
          value={historyQuery}
          onChangeText={setHistoryQuery}
          placeholder="np. Berlin, A4, notatka…"
          placeholderTextColor={colors.placeholder}
        />
      </View>
      <Text style={styles.listHeaderSub}>
        Znaleziono: {filtered.length}
        {filtered.length > 0
          ? ` · ${formatDatePL(filtered[filtered.length - 1].date)} – ${formatDatePL(filtered[0].date)}`
          : ''}
      </Text>

      <View style={[styles.listCard, { marginTop: 8 }]}>
        {filtered.length === 0 ? (
          <Text style={styles.emptyHint}>Brak dni w wybranym zakresie.</Text>
        ) : (
          filtered.map((day) => {
            const openPreview = previewDate === day.date;
            const km = dayDistanceKm(day);
            const p1 = day.workTime1 || day.workSum || '—';
            return (
              <View key={day.id} style={styles.dayRow}>
                <TouchableOpacity onPress={() => onOpenInCalendar(day.date)} activeOpacity={0.7}>
                  <Text style={styles.dayRowDate}>
                    {formatDatePL(day.date)} · {weekdayName(day.date)}
                  </Text>
                  <Text style={styles.daySummaryBottom} numberOfLines={2}>
                    <Text style={styles.metaStartEnd}>
                      Rozpoczęcie {day.startTime || '—'} · Koniec {day.endTime || '—'}
                    </Text>
                  </Text>
                  <Text style={styles.daySummaryBottom} numberOfLines={2}>
                    <Text style={styles.metaWork}>P {p1}</Text>
                    <Text style={styles.metaMuted}> · </Text>
                    <Text style={styles.metaDrive}>J {day.dailyDriving || '—'}</Text>
                    {km != null ? (
                      <Text style={styles.metaKm}> · {km.toLocaleString('pl-PL')} km</Text>
                    ) : (
                      <Text style={styles.metaMuted}> · — km</Text>
                    )}
                  </Text>
                  {(day.startPlace.address || day.endPlace.address) && (
                    <Text style={styles.dayRowMeta} numberOfLines={2}>
                      {[day.startPlace.address, day.endPlace.address].filter(Boolean).join(' → ')}
                    </Text>
                  )}
                </TouchableOpacity>
                <View style={styles.dayActions}>
                  <View style={styles.dayActionsLeft}>
                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        styles.actionBtnExpand,
                        openPreview && styles.actionBtnActive,
                      ]}
                      onPress={() => onTogglePreview(day.date)}>
                      <Text style={[styles.actionBtnText, styles.actionBtnTextExpand]}>
                        {openPreview ? 'Zwiń' : 'Szczegóły'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnEdit]}
                      onPress={() => onEdit(day.date)}>
                      <Text style={[styles.actionBtnText, styles.actionBtnTextEdit]}>Edytuj</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    style={styles.actionBtnDeleteIcon}
                    onPress={() => onDelete(day)}
                    accessibilityLabel="Usuń dzień"
                    hitSlop={8}>
                    <Text style={styles.actionBtnDeleteIconGlyph}>🗑</Text>
                  </TouchableOpacity>
                </View>
                {openPreview ? renderPreview(day) : null}
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

function StatsPanel({
  styles,
  colors,
  days,
  statsFrom,
  statsTo,
  setStatsFrom,
  setStatsTo,
  today,
}: {
  styles: ReturnType<typeof createWorkDayStyles>;
  colors: { placeholder: string; textMuted: string };
  days: WorkDay[];
  statsFrom: string;
  statsTo: string;
  setStatsFrom: (v: string) => void;
  setStatsTo: (v: string) => void;
  today: string;
}) {
  const stats = useMemo(
    () => buildDetailedWorkStats(days, statsFrom, statsTo),
    [days, statsFrom, statsTo],
  );

  const applyPreset = (kind: 'week' | 'month' | 'biweek') => {
    if (kind === 'week') {
      const r = weekRange(today);
      setStatsFrom(r.from);
      setStatsTo(r.to);
    } else if (kind === 'month') {
      const r = monthRange(today);
      setStatsFrom(r.from);
      setStatsTo(r.to);
    } else {
      const r = biweeklyRange(today);
      setStatsFrom(r.from);
      setStatsTo(r.to);
    }
  };

  return (
    <View>
      <Text style={styles.sectionLabel}>Zakres</Text>
      <View style={styles.row}>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('week')}>
          <Text style={styles.periodToggleText}>Tydzień</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('month')}>
          <Text style={styles.periodToggleText}>Miesiąc</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodToggle} onPress={() => applyPreset('biweek')}>
          <Text style={styles.periodToggleText}>2 tyg.</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.row, { marginTop: 8 }]}>
        <View style={[styles.formGroup, styles.half]}>
          <Text style={styles.label}>Od</Text>
          <TextInput
            style={styles.input}
            value={statsFrom}
            onChangeText={setStatsFrom}
            placeholder="RRRR-MM-DD"
            placeholderTextColor={colors.placeholder}
          />
        </View>
        <View style={[styles.formGroup, styles.half]}>
          <Text style={styles.label}>Do</Text>
          <TextInput
            style={styles.input}
            value={statsTo}
            onChangeText={setStatsTo}
            placeholder="RRRR-MM-DD"
            placeholderTextColor={colors.placeholder}
          />
        </View>
      </View>

      <Text style={styles.hint}>{stats.label}</Text>

      <View style={styles.statsGrid}>
        <View style={styles.statsTile}>
          <Text style={styles.statsTileLabel}>Praca</Text>
          <Text style={styles.statsTileValue}>{formatMinutesAsDuration(stats.workTime1Minutes)}</Text>
        </View>
        <View style={styles.statsTile}>
          <Text style={styles.statsTileLabel}>Jazda</Text>
          <Text style={styles.statsTileValue}>{formatMinutesAsDuration(stats.drivingMinutes)}</Text>
        </View>
        <View style={styles.statsTile}>
          <Text style={styles.statsTileLabel}>Kilometry</Text>
          <Text style={styles.statsTileValue}>
            {stats.totalKm.toLocaleString('pl-PL')} km
          </Text>
        </View>
        <View style={styles.statsTile}>
          <Text style={styles.statsTileLabel}>Dni pracy</Text>
          <Text style={styles.statsTileValue}>{stats.workDaysCount}</Text>
        </View>
        <View style={styles.statsTile}>
          <Text style={styles.statsTileLabel}>Czas wolny</Text>
          <Text style={styles.statsTileValue}>{stats.freeDaysCount} dni</Text>
        </View>
      </View>
    </View>
  );
}
