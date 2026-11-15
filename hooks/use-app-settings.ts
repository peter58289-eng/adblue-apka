import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { ThemeMode } from '../types/app-theme';

const SETTINGS_KEY = 'adblue-app-settings-v1';

type AppSettings = {
  themeMode: ThemeMode;
};

const defaultSettings: AppSettings = {
  themeMode: 'light',
};

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SETTINGS_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as Partial<AppSettings>;
          setSettings({
            themeMode: parsed.themeMode === 'dark' ? 'dark' : 'light',
          });
        }
      } catch {
        /* keep defaults */
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  }, []);

  const setThemeMode = useCallback(
    async (themeMode: ThemeMode) => {
      await persist({ ...settings, themeMode });
    },
    [persist, settings],
  );

  return {
    isLoading: isLoading,
    themeMode: settings.themeMode,
    setThemeMode,
  };
}
