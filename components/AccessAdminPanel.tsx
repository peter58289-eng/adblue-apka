import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { normalizeEmail } from '../config/auth';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAuthStyles } from '../styles/auth-styles';
import { AccessUser } from '../types/access-user';
import {
  setAccessUserActive,
  subscribeAccessUsers,
  upsertAccessUser,
} from '../utils/access-users';

export function AccessAdminPanel() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAuthStyles(colors), [colors]);

  const [users, setUsers] = useState<AccessUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAccessUsers(
      (next) => {
        setUsers(next);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );
    return unsub;
  }, []);

  const onAdd = async () => {
    setError(null);
    const name = displayName.trim();
    const mail = normalizeEmail(email);
    if (!name) {
      setError('Podaj imię i nazwisko.');
      return;
    }
    if (!mail.includes('@')) {
      setError('Podaj prawidłowy e-mail.');
      return;
    }
    setBusy(true);
    try {
      await upsertAccessUser({ email: mail, displayName: name, active: true });
      setDisplayName('');
      setEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się dodać dostępu.');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = (user: AccessUser) => {
    const nextActive = !user.active;
    Alert.alert(
      nextActive ? 'Włącz dostęp' : 'Wyłącz dostęp',
      nextActive
        ? `Przywrócić dostęp dla ${user.displayName}?`
        : `Wyłączyć dostęp dla ${user.displayName}?`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: nextActive ? 'Włącz' : 'Wyłącz',
          style: nextActive ? 'default' : 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await setAccessUserActive(user.email, nextActive);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Nie udało się zmienić dostępu.');
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={styles.card}>
        <Text style={styles.title}>Dodaj dostęp</Text>
        <View style={styles.fieldBlock}>
          <Text style={styles.label}>Imię i nazwisko</Text>
          <TextInput
            style={styles.input}
            placeholder="Jan Kowalski"
            placeholderTextColor={colors.placeholder}
            value={displayName}
            onChangeText={setDisplayName}
            editable={!busy}
          />
        </View>
        <View style={styles.fieldBlock}>
          <Text style={styles.label}>E-mail</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="email@firma.pl"
            placeholderTextColor={colors.placeholder}
            value={email}
            onChangeText={setEmail}
            editable={!busy}
          />
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, busy && styles.primaryBtnDisabled]}
          onPress={() => void onAdd()}
          disabled={busy}
          accessibilityRole="button">
          {busy ? (
            <ActivityIndicator color={colors.textInverse} />
          ) : (
            <Text style={styles.primaryBtnText}>Dodaj dostęp</Text>
          )}
        </TouchableOpacity>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>

      <Text style={styles.sectionLabel}>Użytkownicy z dostępem ({users.length})</Text>

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 16 }} />
      ) : users.length === 0 ? (
        <Text style={styles.infoText}>Brak osób na liście. Dodaj pierwszego kierowcę powyżej.</Text>
      ) : (
        users.map((user) => (
          <View key={user.id} style={styles.userRow}>
            <View style={styles.userBody}>
              <Text style={styles.userName}>{user.displayName || 'Bez nazwy'}</Text>
              <Text style={styles.userEmail}>{user.email}</Text>
              <View style={[styles.chip, user.active ? styles.chipActive : styles.chipInactive, { marginTop: 6 }]}>
                <Text style={[styles.chipText, user.active ? styles.chipTextActive : styles.chipTextInactive]}>
                  {user.active ? 'Aktywny' : 'Wyłączony'}
                </Text>
              </View>
            </View>
            <View style={styles.rowActions}>
              <TouchableOpacity onPress={() => toggleActive(user)} accessibilityRole="button">
                <Text style={user.active ? styles.actionText : styles.actionTextEnable}>
                  {user.active ? 'Wyłącz' : 'Włącz'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}

      <Text style={styles.footerNote}>Tylko admin widzi ten ekran.</Text>
    </ScrollView>
  );
}
