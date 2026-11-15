import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useAppSettings } from '../hooks/use-app-settings';
import { AppThemeColors, ThemeMode, getThemeColors } from '../types/app-theme';

type AppThemeContextValue = {
  isLoading: boolean;
  mode: ThemeMode;
  colors: AppThemeColors;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
};

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const { isLoading, themeMode, setThemeMode } = useAppSettings();
  const colors = useMemo(() => getThemeColors(themeMode), [themeMode]);

  const value = useMemo(
    () => ({
      isLoading,
      mode: themeMode,
      colors,
      setThemeMode,
    }),
    [isLoading, themeMode, colors, setThemeMode],
  );

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme(): AppThemeContextValue {
  const ctx = useContext(AppThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used within AppThemeProvider');
  }
  return ctx;
}
