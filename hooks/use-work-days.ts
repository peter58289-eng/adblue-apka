import { useCallback, useEffect, useRef, useState } from 'react';

import { createEmptyWorkDay, WorkDay, WorkDaysStorage } from '../types/work-day';
import {
  emptyWorkDaysStorage,
  loadWorkDaysStorage,
  saveWorkDaysStorage,
  todayIsoDate,
} from '../utils/work-days-storage';

export function useWorkDays() {
  const [storage, setStorage] = useState<WorkDaysStorage>(emptyWorkDaysStorage());
  const [ready, setReady] = useState(false);
  const storageRef = useRef(storage);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadWorkDaysStorage();
      if (cancelled) return;
      storageRef.current = loaded;
      setStorage(loaded);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (updater: (prev: WorkDaysStorage) => WorkDaysStorage) => {
    const next = updater(storageRef.current);
    storageRef.current = next;
    setStorage(next);
    await saveWorkDaysStorage(next);
    return next;
  }, []);

  const days = storage.days;

  const upsertDayForDate = useCallback(
    async (date: string) => {
      const existing = storageRef.current.days.find((d) => d.date === date);
      if (existing) return existing;

      const day = createEmptyWorkDay(
        date,
        storageRef.current.lastVehicleRegistration,
        storageRef.current.lastTrailerRegistration,
      );
      await persist((prev) => ({
        ...prev,
        days: [day, ...prev.days],
      }));
      return day;
    },
    [persist],
  );

  const updateDay = useCallback(
    async (id: string, patch: Partial<WorkDay>) => {
      await persist((prev) => {
        const daysNext = prev.days.map((d) =>
          d.id === id
            ? {
                ...d,
                ...patch,
                startPlace: patch.startPlace ? { ...d.startPlace, ...patch.startPlace } : d.startPlace,
                endPlace: patch.endPlace ? { ...d.endPlace, ...patch.endPlace } : d.endPlace,
                photos: patch.photos !== undefined ? patch.photos : d.photos,
                updatedAt: new Date().toISOString(),
              }
            : d,
        );
        const updated = daysNext.find((d) => d.id === id);
        const nextVehicle = updated?.vehicleRegistration?.trim() ?? '';
        const nextTrailer = updated?.trailerRegistration?.trim() ?? '';
        return {
          ...prev,
          days: daysNext,
          // Zapamiętuj ostatnie nr tylko gdy uzupełnione (zapis bez rubryk jest OK)
          lastVehicleRegistration: nextVehicle || prev.lastVehicleRegistration,
          lastTrailerRegistration: nextTrailer || prev.lastTrailerRegistration,
        };
      });
    },
    [persist],
  );

  const removeDay = useCallback(
    async (id: string) => {
      await persist((prev) => ({
        ...prev,
        days: prev.days.filter((d) => d.id !== id),
      }));
    },
    [persist],
  );

  const getDay = useCallback((id: string) => days.find((d) => d.id === id) ?? null, [days]);

  const getDayByDate = useCallback(
    (date: string) => days.find((d) => d.date === date) ?? null,
    [days],
  );

  return {
    ready,
    days,
    lastVehicleRegistration: storage.lastVehicleRegistration,
    lastTrailerRegistration: storage.lastTrailerRegistration,
    upsertDayForDate,
    updateDay,
    removeDay,
    getDay,
    getDayByDate,
    todayIsoDate,
  };
}
