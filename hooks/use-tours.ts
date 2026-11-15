import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  AppStorage,
  LoadingInfo,
  MAX_UNLOADINGS_PER_TOUR,
  newId,
  Tour,
  UnloadingOrder,
} from '../types/tour';
import {
  calcRemaining,
  calcRemainingPlannedUnloadings,
  calcTankPlanDifference,
  calcTotalAvailable,
  calcTotalAvailableRaw,
  calcTotalLoaded,
  calcTotalPlannedUnloadings,
  calcTotalUnloaded,
  getLastCompletedTour,
  getSortedUnloadings,
} from '../utils/tour-calc';
import { createNewTour, loadAppStorage, saveAppStorage } from '../utils/migrate-storage';
import { deleteTourPhotos } from '../utils/tour-media';

function updateTour(storage: AppStorage, tourId: string, updater: (tour: Tour) => Tour): AppStorage {
  return {
    ...storage,
    tours: storage.tours.map((t) => (t.id === tourId ? updater(t) : t)),
  };
}

function getActiveTour(storage: AppStorage): Tour | null {
  if (!storage.activeTourId) return null;
  return storage.tours.find((t) => t.id === storage.activeTourId && t.status === 'active') ?? null;
}

function getPreparedTours(storage: AppStorage): Tour[] {
  return storage.tours
    .filter((t) => t.status === 'prepared')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

export function useTours() {
  const [storage, setStorage] = useState<AppStorage>({
    version: 2,
    activeTourId: null,
    tours: [],
  });
  const storageRef = useRef(storage);
  storageRef.current = storage;
  const [isLoading, setIsLoading] = useState(true);
  const [workingTourId, setWorkingTourId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const data = await loadAppStorage();
      if (active) {
        setStorage(data);
        storageRef.current = data;
        setIsLoading(false);
        const activeTour = getActiveTour(data);
        const prepared = getPreparedTours(data);
        setWorkingTourId(activeTour?.id ?? prepared[0]?.id ?? null);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const persist = useCallback(async (updater: (prev: AppStorage) => AppStorage) => {
    const next = updater(storageRef.current);
    storageRef.current = next;
    setStorage(next);
    await saveAppStorage(next);
    return next;
  }, []);

  const activeTour = useMemo(() => getActiveTour(storage), [storage]);

  const preparedTours = useMemo(() => getPreparedTours(storage), [storage.tours]);

  const workingTour = useMemo(() => {
    if (workingTourId) {
      const found = storage.tours.find((t) => t.id === workingTourId);
      if (found && (found.status === 'active' || found.status === 'prepared')) return found;
    }
    return activeTour ?? preparedTours[0] ?? null;
  }, [workingTourId, storage.tours, activeTour, preparedTours]);

  const isWorkingTourPrepared = workingTour?.status === 'prepared';

  const archivedTours = useMemo(
    () =>
      storage.tours
        .filter((t) => t.status === 'completed')
        .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt)),
    [storage.tours],
  );

  const activeRemainingLiters = useMemo(
    () => (activeTour ? calcRemaining(activeTour) : 0),
    [activeTour],
  );

  const suggestedCarryOver = useMemo(() => {
    if (activeTour) return Math.max(0, activeRemainingLiters);
    const last = getLastCompletedTour(storage.tours);
    return last ? Math.max(0, calcRemaining(last)) : 0;
  }, [storage.tours, activeTour, activeRemainingLiters]);

  const totalLoaded = useMemo(
    () => (workingTour ? calcTotalLoaded(workingTour.loadings) : 0),
    [workingTour],
  );

  const totalAvailable = useMemo(
    () => (workingTour ? calcTotalAvailable(workingTour) : 0),
    [workingTour],
  );

  const totalUnloaded = useMemo(
    () => (workingTour ? calcTotalUnloaded(workingTour.unloadings) : 0),
    [workingTour],
  );

  const totalPlannedUnloadings = useMemo(
    () => (workingTour ? calcTotalPlannedUnloadings(workingTour.unloadings) : 0),
    [workingTour],
  );

  const remainingLiters = useMemo(
    () => (workingTour ? calcRemaining(workingTour) : 0),
    [workingTour],
  );

  const remainingPlannedUnloadings = useMemo(
    () => (workingTour ? calcRemainingPlannedUnloadings(workingTour.unloadings) : 0),
    [workingTour],
  );

  const tankPlanDifference = useMemo(
    () => (workingTour ? calcTankPlanDifference(workingTour) : 0),
    [workingTour],
  );

  const sortedUnloadings = useMemo(
    () => (workingTour ? getSortedUnloadings(workingTour) : []),
    [workingTour],
  );

  const canAddMoreUnloadings = (workingTour?.unloadings.length ?? 0) < MAX_UNLOADINGS_PER_TOUR;
  const hasLoadings = (workingTour?.loadings.length ?? 0) > 0;

  const startTour = useCallback(
    async (carryOverLiters: number) => {
      const tour = createNewTour(carryOverLiters, storage.tours, 'active');
      await persist((prev) => ({
        version: 2,
        activeTourId: tour.id,
        tours: [...prev.tours, tour],
      }));
      setWorkingTourId(tour.id);
    },
    [persist, storage.tours],
  );

  const prepareTour = useCallback(async () => {
    const tour = createNewTour(0, storage.tours, 'prepared');
    await persist((prev) => ({
      ...prev,
      tours: [...prev.tours, tour],
    }));
    setWorkingTourId(tour.id);
    return tour.id;
  }, [persist, storage.tours]);

  const removePreparedTour = useCallback(
    async (id: string) => {
      await persist((prev) => {
        const target = prev.tours.find((t) => t.id === id);
        if (!target || target.status !== 'prepared') return prev;
        return {
          ...prev,
          tours: prev.tours.filter((t) => t.id !== id),
        };
      });
      setWorkingTourId((prev) => {
        if (prev !== id) return prev;
        return activeTour?.id ?? null;
      });
    },
    [persist, activeTour?.id],
  );

  const cancelActiveTour = useCallback(
    async (id: string) => {
      await persist((prev) => {
        const target = prev.tours.find((t) => t.id === id);
        if (!target || target.status !== 'active' || prev.activeTourId !== id) return prev;
        return {
          version: 2,
          activeTourId: null,
          tours: prev.tours.filter((t) => t.id !== id),
        };
      });
      setWorkingTourId((prev) => (prev === id ? null : prev));
    },
    [persist],
  );

  const removeArchivedTour = useCallback(
    async (id: string) => {
      await persist((prev) => {
        const target = prev.tours.find((t) => t.id === id);
        if (!target || target.status !== 'completed') return prev;
        return {
          ...prev,
          tours: prev.tours.filter((t) => t.id !== id),
        };
      });
    },
    [persist],
  );

  const completeTour = useCallback(async (): Promise<string | null> => {
    const now = new Date().toISOString();
    let nextPreparedId: string | null = null;

    await persist((prev) => {
      const activeId = prev.activeTourId;
      if (!activeId) return prev;

      const activeBefore = prev.tours.find((t) => t.id === activeId);
      const remainingOnComplete = activeBefore ? Math.max(0, calcRemaining(activeBefore)) : 0;

      let nextStorage: AppStorage = updateTour(prev, activeId, (t) => ({
        ...t,
        status: 'completed',
        completedAt: now,
      }));

      const prepared = getPreparedTours(nextStorage);
      if (prepared.length > 0) {
        const nextPrepared = prepared[0];
        nextPreparedId = nextPrepared.id;
        nextStorage = updateTour(nextStorage, nextPrepared.id, (t) => ({
          ...t,
          carryOverLiters: t.carryOverLiters > 0 ? t.carryOverLiters : remainingOnComplete,
        }));
      }

      return { ...nextStorage, activeTourId: null };
    });

    setWorkingTourId(nextPreparedId);
    return nextPreparedId;
  }, [persist]);

  const activatePreparedTour = useCallback(
    async (id: string) => {
      await persist((prev) => {
        const target = prev.tours.find((t) => t.id === id);
        if (!target || target.status !== 'prepared') return prev;
        return {
          ...updateTour(prev, id, (t) => ({ ...t, status: 'active' as const })),
          activeTourId: id,
        };
      });
      setWorkingTourId(id);
    },
    [persist],
  );

  const updateWorkingTour = useCallback(
    async (updater: (tour: Tour) => Tour) => {
      const tourId = workingTour?.id;
      if (!tourId) return;
      await persist((prev) => updateTour(prev, tourId, updater));
    },
    [persist, workingTour?.id],
  );

  const addLoading = useCallback(
    async (loading: Omit<LoadingInfo, 'id'>) => {
      const newLoading: LoadingInfo = { ...loading, id: newId() };
      await updateWorkingTour((t) => ({
        ...t,
        loadings: [...t.loadings, newLoading],
      }));
    },
    [updateWorkingTour],
  );

  const updateLoading = useCallback(
    async (id: string, updates: Partial<Omit<LoadingInfo, 'id'>>) => {
      await updateWorkingTour((t) => ({
        ...t,
        loadings: t.loadings.map((l) => {
          if (l.id !== id) return l;
          const next: LoadingInfo = { ...l, ...updates };
          if ('address' in updates && !updates.address?.trim()) {
            next.address = undefined;
          }
          if ('latitude' in updates || 'longitude' in updates) {
            if (updates.latitude == null || updates.longitude == null) {
              next.latitude = undefined;
              next.longitude = undefined;
            }
          }
          return next;
        }),
      }));
    },
    [updateWorkingTour],
  );

  const setTourCarryOver = useCallback(
    async (carryOverLiters: number) => {
      await updateWorkingTour((t) => ({ ...t, carryOverLiters }));
    },
    [updateWorkingTour],
  );

  const setTourTankLiters = useCallback(
    async (liters: number | null) => {
      await updateWorkingTour((t) => {
        if (liters == null || liters < 0) {
          return { ...t, tankLitersOverride: undefined };
        }
        const raw = calcTotalAvailableRaw(t);
        const override = Math.abs(liters - raw) < 0.5 ? undefined : liters;
        return { ...t, tankLitersOverride: override };
      });
    },
    [updateWorkingTour],
  );

  const setTourVehicle = useCallback(
    async (tractorRegistration: string, trailerRegistration: string) => {
      await updateWorkingTour((t) => ({
        ...t,
        tractorRegistration: tractorRegistration,
        trailerRegistration: trailerRegistration,
      }));
    },
    [updateWorkingTour],
  );

  const removeLoading = useCallback(
    async (id: string) => {
      await updateWorkingTour((t) => {
        const loading = t.loadings.find((l) => l.id === id);
        void deleteTourPhotos(loading?.photos);
        return {
          ...t,
          loadings: t.loadings.filter((l) => l.id !== id),
        };
      });
    },
    [updateWorkingTour],
  );

  const addUnloading = useCallback(
    async (order: Omit<UnloadingOrder, 'id' | 'sortOrder' | 'status'>) => {
      let added = false;
      await updateWorkingTour((t) => {
        if (t.unloadings.length >= MAX_UNLOADINGS_PER_TOUR) return t;
        const maxSort = t.unloadings.reduce((m, o) => Math.max(m, o.sortOrder), -1);
        const newOrder: UnloadingOrder = {
          ...order,
          id: newId(),
          sortOrder: maxSort + 1,
          status: 'pending',
          actualLiters: order.actualLiters ?? 0,
        };
        added = true;
        return { ...t, unloadings: [...t.unloadings, newOrder] };
      });
      return added;
    },
    [updateWorkingTour],
  );

  const updateUnloading = useCallback(
    async (id: string, updates: Partial<UnloadingOrder>) => {
      await updateWorkingTour((t) => ({
        ...t,
        unloadings: t.unloadings.map((o) => {
          if (o.id !== id) return o;
          const next: UnloadingOrder = { ...o, ...updates };
          if ('latitude' in updates || 'longitude' in updates) {
            if (updates.latitude == null || updates.longitude == null) {
              next.latitude = undefined;
              next.longitude = undefined;
            }
          }
          return next;
        }),
      }));
    },
    [updateWorkingTour],
  );

  const removeUnloading = useCallback(
    async (id: string) => {
      await updateWorkingTour((t) => {
        const order = t.unloadings.find((o) => o.id === id);
        void deleteTourPhotos(order?.photos);
        return {
          ...t,
          unloadings: t.unloadings.filter((o) => o.id !== id),
        };
      });
    },
    [updateWorkingTour],
  );

  const markArrived = useCallback(
    async (id: string) => {
      if (isWorkingTourPrepared) return;
      await updateUnloading(id, {
        status: 'en_route',
        arrivedAt: new Date().toISOString(),
      });
    },
    [updateUnloading, isWorkingTourPrepared],
  );

  const saveUnloadingLiters = useCallback(
    async (id: string, liters: number) => {
      if (isWorkingTourPrepared) return;
      await updateUnloading(id, {
        actualLiters: liters,
        status: 'completed',
        completedAt: new Date().toISOString(),
      });
    },
    [updateUnloading, isWorkingTourPrepared],
  );

  const moveUnloading = useCallback(
    async (id: string, direction: 'up' | 'down') => {
      await updateWorkingTour((t) => {
        const sorted = getSortedUnloadings(t);
        const index = sorted.findIndex((o) => o.id === id);
        if (index < 0) return t;
        const swapIndex = direction === 'up' ? index - 1 : index + 1;
        if (swapIndex < 0 || swapIndex >= sorted.length) return t;

        const a = sorted[index];
        const b = sorted[swapIndex];
        const unloadings = t.unloadings.map((o) => {
          if (o.id === a.id) return { ...o, sortOrder: b.sortOrder };
          if (o.id === b.id) return { ...o, sortOrder: a.sortOrder };
          return o;
        });
        return { ...t, unloadings };
      });
    },
    [updateWorkingTour],
  );

  const getTourById = useCallback(
    (id: string) => storage.tours.find((t) => t.id === id) ?? null,
    [storage.tours],
  );

  return {
    isLoading,
    activeTour,
    preparedTours,
    workingTour,
    isWorkingTourPrepared,
    workingTourId,
    setWorkingTourId,
    archivedTours,
    suggestedCarryOver,
    activeRemainingLiters,
    totalLoaded,
    totalAvailable,
    totalPlannedUnloadings,
    totalUnloaded,
    remainingLiters,
    remainingPlannedUnloadings,
    tankPlanDifference,
    sortedUnloadings,
    hasLoadings,
    canAddMoreUnloadings,
    maxUnloadings: MAX_UNLOADINGS_PER_TOUR,
    startTour,
    prepareTour,
    removePreparedTour,
    cancelActiveTour,
    removeArchivedTour,
    completeTour,
    activatePreparedTour,
    addLoading,
    updateLoading,
    setTourCarryOver,
    setTourTankLiters,
    setTourVehicle,
    removeLoading,
    addUnloading,
    updateUnloading,
    removeUnloading,
    markArrived,
    saveUnloadingLiters,
    moveUnloading,
    getTourById,
  };
}
