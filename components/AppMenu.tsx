import { Ionicons } from '@expo/vector-icons';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Text, TouchableOpacity, View } from 'react-native';

import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAppStyles } from '../styles/create-app-styles';
import { ThemeMode } from '../types/app-theme';

const ImportantNotesPanel = lazy(() =>
  import('./ImportantNotesPanel').then((module) => ({ default: module.ImportantNotesPanel })),
);
const WorkTimeArchivePanel = lazy(() =>
  import('./WorkTimeArchivePanel').then((module) => ({ default: module.WorkTimeArchivePanel })),
);
const FuelingsArchivePanel = lazy(() =>
  import('./FuelingsArchivePanel').then((module) => ({ default: module.FuelingsArchivePanel })),
);
const AccessAdminPanel = lazy(() =>
  import('./AccessAdminPanel').then((module) => ({ default: module.AccessAdminPanel })),
);

type MenuPanel = 'list' | 'settings' | 'important' | 'work-time-archive' | 'fuelings-archive' | 'access';

type Props = {
  archiveCount?: number;
  onOpenArchive?: () => void;
  onOpenFuelings?: () => void;
};

export function AppMenu({
  archiveCount = 0,
  onOpenArchive,
  onOpenFuelings,
}: Props) {
  const { mode, setThemeMode, colors } = useAppTheme();
  const styles = useMemo(() => createAppStyles(colors), [colors]);
  const { isAdmin, email, access, signOut } = useAuth();
  const [panel, setPanel] = useState<MenuPanel>('list');

  useEffect(() => {
    if (Platform.OS !== 'android' || panel === 'list') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPanel('list');
      return true;
    });
    return () => sub.remove();
  }, [panel]);

  const selectTheme = (next: ThemeMode) => {
    if (next !== mode) void setThemeMode(next);
  };

  if (panel === 'settings') {
    return (
      <View style={styles.menuScreen}>
        <View style={styles.menuHeader}>
          <TouchableOpacity
            style={styles.menuBackBtn}
            onPress={() => setPanel('list')}
            accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={styles.menuBackText}>Menu</Text>
          </TouchableOpacity>
          <Text style={styles.menuTitle}>Ustawienia</Text>
          <Text style={styles.menuSubtitle}>Motyw aplikacji i konto</Text>
        </View>
        <View style={styles.menuContent}>
          <View style={styles.menuThemeRow}>
            <Text style={styles.menuThemeLabel}>Motyw</Text>
            <View style={styles.themeToggle}>
              <TouchableOpacity
                style={[styles.themeToggleBtn, mode === 'light' && styles.themeToggleBtnActive]}
                onPress={() => selectTheme('light')}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === 'light' }}>
                <Text
                  style={[styles.themeToggleText, mode === 'light' && styles.themeToggleTextActive]}>
                  Jasny
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.themeToggleBtn, mode === 'dark' && styles.themeToggleBtnActive]}
                onPress={() => selectTheme('dark')}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === 'dark' }}>
                <Text
                  style={[styles.themeToggleText, mode === 'dark' && styles.themeToggleTextActive]}>
                  Ciemny
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.menuThemeRow, { marginTop: 12, flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text style={styles.menuThemeLabel}>Zalogowano</Text>
            <Text style={{ marginTop: 4, color: colors.textMuted, fontSize: 13 }}>
              {access?.displayName ? `${access.displayName} · ` : ''}
              {email}
            </Text>
            <TouchableOpacity
              style={{ marginTop: 10 }}
              onPress={() => void signOut()}
              accessibilityRole="button">
              <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 14 }}>Wyloguj</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  if (panel === 'important') {
    return (
      <View style={styles.menuScreen}>
        <View style={styles.menuHeader}>
          <TouchableOpacity
            style={styles.menuBackBtn}
            onPress={() => setPanel('list')}
            accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={styles.menuBackText}>Menu</Text>
          </TouchableOpacity>
          <Text style={styles.menuTitle}>Ważne notatki</Text>
          <Text style={styles.menuSubtitle}>Usterki, uwagi, dokumenty</Text>
        </View>
        <Suspense
          fallback={
            <View style={styles.menuContent}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          }>
          <ImportantNotesPanel />
        </Suspense>
      </View>
    );
  }

  if (panel === 'work-time-archive') {
    return (
      <View style={styles.menuScreen}>
        <View style={styles.menuHeader}>
          <TouchableOpacity
            style={styles.menuBackBtn}
            onPress={() => setPanel('list')}
            accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={styles.menuBackText}>Menu</Text>
          </TouchableOpacity>
          <Text style={styles.menuTitle}>Archiwum czasu pracy</Text>
          <Text style={styles.menuSubtitle}>Wygenerowane PDF ewidencji</Text>
        </View>
        <Suspense
          fallback={
            <View style={styles.menuContent}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          }>
          <WorkTimeArchivePanel />
        </Suspense>
      </View>
    );
  }

  if (panel === 'fuelings-archive') {
    return (
      <View style={styles.menuScreen}>
        <View style={styles.menuHeader}>
          <TouchableOpacity
            style={styles.menuBackBtn}
            onPress={() => setPanel('list')}
            accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={styles.menuBackText}>Menu</Text>
          </TouchableOpacity>
          <Text style={styles.menuTitle}>Archiwum tankowań</Text>
          <Text style={styles.menuSubtitle}>Wygenerowane PDF tankowań</Text>
        </View>
        <Suspense
          fallback={
            <View style={styles.menuContent}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          }>
          <FuelingsArchivePanel />
        </Suspense>
      </View>
    );
  }

  if (panel === 'access' && isAdmin) {
    return (
      <View style={styles.menuScreen}>
        <View style={styles.menuHeader}>
          <TouchableOpacity
            style={styles.menuBackBtn}
            onPress={() => setPanel('list')}
            accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={styles.menuBackText}>Menu</Text>
          </TouchableOpacity>
          <Text style={styles.menuTitle}>Dostęp do aplikacji</Text>
          <Text style={styles.menuSubtitle}>Dodawaj i wyłączaj konta kierowców</Text>
        </View>
        <Suspense
          fallback={
            <View style={styles.menuContent}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          }>
          <AccessAdminPanel />
        </Suspense>
      </View>
    );
  }

  return (
    <View style={styles.menuScreen}>
      <View style={styles.menuHeader}>
        <Text style={styles.menuTitle}>Menu</Text>
        <Text style={styles.menuSubtitle}>Archiwa, tankowanie, notatki, ustawienia</Text>
      </View>

      <View style={styles.menuContent}>
        <TouchableOpacity
          style={styles.menuLinkBtn}
          onPress={onOpenFuelings}
          accessibilityRole="button">
          <Ionicons name="water-outline" size={22} color="#42a5f5" style={styles.menuLinkIconWrap} />
          <View style={styles.menuLinkBody}>
            <Text style={styles.menuLinkTitle}>Tankowanie</Text>
            <Text style={styles.menuLinkHint}>Litry, km, stacja · zużycie L/100 km</Text>
          </View>
          <Text style={styles.menuLinkChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuLinkBtn}
          onPress={() => setPanel('important')}
          accessibilityRole="button">
          <Ionicons name="warning-outline" size={22} color={colors.warning} style={styles.menuLinkIconWrap} />
          <View style={styles.menuLinkBody}>
            <Text style={styles.menuLinkTitle}>Ważne notatki</Text>
            <Text style={styles.menuLinkHint}>Usterki, uwagi, dokumenty</Text>
          </View>
          <Text style={styles.menuLinkChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuLinkBtn}
          onPress={onOpenArchive}
          accessibilityRole="button">
          <Ionicons name="file-tray-full-outline" size={22} color={colors.accentSoft} style={styles.menuLinkIconWrap} />
          <View style={styles.menuLinkBody}>
            <Text style={styles.menuLinkTitle}>Archiwum Rozładunków</Text>
            <Text style={styles.menuLinkHint}>
              Zakończone tury{archiveCount > 0 ? ` · ${archiveCount}` : ''}
            </Text>
          </View>
          <Text style={styles.menuLinkChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuLinkBtn}
          onPress={() => setPanel('work-time-archive')}
          accessibilityRole="button">
          <Ionicons name="time-outline" size={22} color={colors.accentSoft} style={styles.menuLinkIconWrap} />
          <View style={styles.menuLinkBody}>
            <Text style={styles.menuLinkTitle}>Archiwum czasu pracy</Text>
            <Text style={styles.menuLinkHint}>Zapisane PDF ewidencji czasu pracy</Text>
          </View>
          <Text style={styles.menuLinkChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.menuLinkBtn}
          onPress={() => setPanel('fuelings-archive')}
          accessibilityRole="button">
          <Ionicons name="document-text-outline" size={22} color="#42a5f5" style={styles.menuLinkIconWrap} />
          <View style={styles.menuLinkBody}>
            <Text style={styles.menuLinkTitle}>Archiwum tankowań</Text>
            <Text style={styles.menuLinkHint}>Zapisane PDF tankowań</Text>
          </View>
          <Text style={styles.menuLinkChevron}>›</Text>
        </TouchableOpacity>

        {isAdmin ? (
          <TouchableOpacity
            style={styles.menuLinkBtn}
            onPress={() => setPanel('access')}
            accessibilityRole="button">
            <Ionicons name="people-outline" size={22} color={colors.accent} style={styles.menuLinkIconWrap} />
            <View style={styles.menuLinkBody}>
              <Text style={styles.menuLinkTitle}>Dostęp do aplikacji</Text>
              <Text style={styles.menuLinkHint}>Oczekujący, zatwierdzanie, włącz / wyłącz</Text>
            </View>
            <Text style={styles.menuLinkChevron}>›</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.menuLinkBtn}
          onPress={() => setPanel('settings')}
          accessibilityRole="button">
          <Ionicons name="settings-outline" size={22} color={colors.accentSoft} style={styles.menuLinkIconWrap} />
          <View style={styles.menuLinkBody}>
            <Text style={styles.menuLinkTitle}>Ustawienia</Text>
            <Text style={styles.menuLinkHint}>Motyw, konto, wylogowanie</Text>
          </View>
          <Text style={styles.menuLinkChevron}>›</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
