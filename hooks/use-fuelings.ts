import { useCallback, useEffect, useRef, useState } from 'react';

import { createEmptyFueling, Fueling, FuelingsStorage } from '../types/fueling';
import {
  emptyFuelingsStorage,
  lastOdometerForVehicle,
  listVehicleRegistrations,
  loadFuelingsStorage,
  sameVehicle,
  saveFuelingsStorage,
  todayIsoDate,
} from '../utils/fuelings-storage';

export function useFuelings() {
  const [storage, setStorage] = useState<FuelingsStorage>(emptyFuelingsStorage());
  const [ready, setReady] = useState(false);
  const storageRef = useRef(storage);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadFuelingsStorage();
      if (cancelled) return;
      storageRef.current = loaded;
      setStorage(loaded);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (updater: (prev: FuelingsStorage) => FuelingsStorage) => {
    const next = updater(storageRef.current);
    storageRef.current = next;
    setStorage(next);
    await saveFuelingsStorage(next);
    return next;
  }, []);

  const fuelings = storage.fuelings;

  const createFueling = useCallback(
    async (date = todayIsoDate(), preferredRegistration?: string) => {
      const registration =
        preferredRegistration?.trim() ||
        storageRef.current.lastVehicleRegistration?.trim() ||
        '';
      const suggestedKm = lastOdometerForVehicle(storageRef.current.fuelings, registration);
      const entry = createEmptyFueling(date, registration, suggestedKm);
      await persist((prev) => ({
        ...prev,
        fuelings: [entry, ...prev.fuelings],
      }));
      return entry;
    },
    [persist],
  );

  const updateFueling = useCallback(
    async (id: string, patch: Partial<Fueling>) => {
      await persist((prev) => {
        const fuelingsNext = prev.fuelings.map((f) =>
          f.id === id
            ? {
                ...f,
                ...patch,
                place: patch.place ? { ...f.place, ...patch.place } : f.place,
                updatedAt: new Date().toISOString(),
              }
            : f,
        );
        const updated = fuelingsNext.find((f) => f.id === id);
        const nextReg = updated?.vehicleRegistration?.trim();

        return {
          ...prev,
          fuelings: fuelingsNext,
          lastVehicleRegistration:
            nextReg !== undefined ? nextReg || '' : prev.lastVehicleRegistration,
        };
      });
    },
    [persist],
  );

  const removeFueling = useCallback(
    async (id: string) => {
      await persist((prev) => ({
        ...prev,
        fuelings: prev.fuelings.filter((f) => f.id !== id),
      }));
    },
    [persist],
  );

  /** Usuwa wszystkie tankowania danego pojazdu (po numerze rejestracyjnym). */
  const removeVehicle = useCallback(
    async (vehicleRegistration: string) => {
      const reg = vehicleRegistration.trim();
      if (!reg) return 0;

      let removedCount = 0;
      await persist((prev) => {
        const remaining = prev.fuelings.filter(
          (f) => !sameVehicle(f.vehicleRegistration, reg),
        );
        removedCount = prev.fuelings.length - remaining.length;
        const stillKnown = listVehicleRegistrations(remaining);
        const lastWasDeleted = sameVehicle(prev.lastVehicleRegistration, reg);
        return {
          ...prev,
          fuelings: remaining,
          lastVehicleRegistration: lastWasDeleted
            ? stillKnown[0] ?? ''
            : prev.lastVehicleRegistration,
        };
      });
      return removedCount;
    },
    [persist],
  );

  const getFueling = useCallback(
    (id: string) => fuelings.find((f) => f.id === id) ?? null,
    [fuelings],
  );

  return {
    ready,
    fuelings,
    lastVehicleRegistration: storage.lastVehicleRegistration,
    createFueling,
    updateFueling,
    removeFueling,
    removeVehicle,
    getFueling,
  };
}
