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

import { isAdminEmail, normalizeEmail } from '../config/auth';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAuthStyles } from '../styles/auth-styles';
import { AccessUser } from '../types/access-user';
import {
  formatLastSeenPl,
  isRecentlyActive,
  removeAccessUser,
  setAccessUserStatus,
  subscribeAccessUsers,
  upsertAccessUser,
} from '../utils/access-users';

function statusLabel(user: AccessUser): string {
  if (user.status === 'pending') return 'Oczekuje';
  if (user.status === 'disabled') return 'Wyłączony';
  return 'Aktywny';
}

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

  const pending = users.filter((u) => u.status === 'pending');
  const approved = users.filter((u) => u.status !== 'pending');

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
      await upsertAccessUser({ email: mail, displayName: name, status: 'active' });
      setDisplayName('');
      setEmail('');
      Alert.alert(
        'Dostęp dodany',
        `${name} ma już dostęp. Aplikację wyślij osobno (e-mail / komunikator).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się dodać dostępu.');
    } finally {
      setBusy(false);
    }
  };

  const approve = (user: AccessUser) => {
    Alert.alert('Zatwierdź dostęp', `Przyznać dostęp dla ${user.displayName}?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Zatwierdź',
        onPress: () => {
          void (async () => {
            try {
              await setAccessUserStatus(user.email, 'active');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Nie udało się zatwierdzić.');
            }
          })();
        },
      },
    ]);
  };

  const rejectPending = (user: AccessUser) => {
    Alert.alert('Odrzuć zgłoszenie', `Odrzucić dostęp dla ${user.displayName}?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Odrzuć',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await setAccessUserStatus(user.email, 'disabled');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Nie udało się odrzucić.');
            }
          })();
        },
      },
    ]);
  };

  const toggleActive = (user: AccessUser) => {
    const nextStatus = user.status === 'active' ? 'disabled' : 'active';
    Alert.alert(
      nextStatus === 'active' ? 'Włącz dostęp' : 'Wyłącz dostęp',
      nextStatus === 'active'
        ? `Przywrócić dostęp dla ${user.displayName}?`
        : `Wyłączyć dostęp dla ${user.displayName}?`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: nextStatus === 'active' ? 'Włącz' : 'Wyłącz',
          style: nextStatus === 'active' ? 'default' : 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await setAccessUserStatus(user.email, nextStatus);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Nie udało się zmienić dostępu.');
              }
            })();
          },
        },
      ],
    );
  };

  const confirmDeleteUser = (user: AccessUser) => {
    if (isAdminEmail(user.email)) {
      Alert.alert('Nie można usunąć', 'Konta administratora nie da się usunąć z listy.');
      return;
    }
    Alert.alert(
      'Usuń użytkownika',
      `Na pewno usunąć ${user.displayName || 'tego użytkownika'} (${user.email}) z listy?\n\nTej operacji nie da się cofnąć.`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Usuń',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await removeAccessUser(user.email);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Nie udało się usunąć użytkownika.');
              }
            })();
          },
        },
      ],
    );
  };

  const renderUserRow = (user: AccessUser, mode: 'pending' | 'list') => {
    const recently = isRecentlyActive(user);
    return (
      <View key={user.id} style={styles.userRow}>
        <View style={styles.userBody}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              accessibilityLabel={recently ? 'Używa aplikacji' : 'Nie używa ostatnio'}
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: recently ? colors.success : colors.danger,
              }}
            />
            <Text style={[styles.userName, { flexShrink: 1 }]}>{user.displayName || 'Bez nazwy'}</Text>
          </View>
          <Text style={styles.userEmail}>{user.email}</Text>
          <Text style={[styles.userEmail, { marginTop: 4 }]}>{formatLastSeenPl(user)}</Text>
          <View
            style={[
              styles.chip,
              user.status === 'active'
                ? styles.chipActive
                : user.status === 'pending'
                  ? { backgroundColor: colors.warningBg }
                  : styles.chipInactive,
              { marginTop: 6 },
            ]}>
            <Text
              style={[
                styles.chipText,
                user.status === 'active'
                  ? styles.chipTextActive
                  : user.status === 'pending'
                    ? { color: colors.warningText }
                    : styles.chipTextInactive,
              ]}>
              {statusLabel(user)}
            </Text>
          </View>
        </View>
        <View style={styles.rowActions}>
          {mode === 'pending' ? (
            <>
              <TouchableOpacity onPress={() => approve(user)} accessibilityRole="button">
                <Text style={styles.actionTextEnable}>Zatwierdź</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => rejectPending(user)} accessibilityRole="button">
                <Text style={styles.actionText}>Odrzuć</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {!isAdminEmail(user.email) ? (
                <TouchableOpacity onPress={() => toggleActive(user)} accessibilityRole="button">
                  <Text style={user.status === 'active' ? styles.actionText : styles.actionTextEnable}>
                    {user.status === 'active' ? 'Wyłącz' : 'Włącz'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {user.status === 'disabled' && !isAdminEmail(user.email) ? (
                <TouchableOpacity onPress={() => confirmDeleteUser(user)} accessibilityRole="button">
                  <Text style={styles.actionText}>Usuń</Text>
                </TouchableOpacity>
              ) : null}
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={styles.card}>
        <Text style={styles.title}>Dodaj dostęp od razu</Text>
        <Text style={styles.subtitle}>
          Gdy ktoś prześle Ci imię, nazwisko i e-mail — wpisz je tutaj. Dostęp będzie od razu
          aktywny. Aplikację (APK) wyślij osobno mailem lub komunikatorem.
        </Text>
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

      <Text style={styles.sectionLabel}>Oczekujący na zatwierdzenie ({pending.length})</Text>
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 16 }} />
      ) : pending.length === 0 ? (
        <Text style={styles.infoText}>Brak oczekujących zgłoszeń.</Text>
      ) : (
        pending.map((user) => renderUserRow(user, 'pending'))
      )}

      <Text style={styles.sectionLabel}>Użytkownicy ({approved.length})</Text>
      <Text style={styles.infoText}>
        Zielona kropka = używał w ostatnich 7 dniach · czerwona = dawno lub wcale. Pod imieniem jest
        data ostatniego uruchomienia.
      </Text>
      {!loading && approved.length === 0 ? (
        <Text style={styles.infoText}>Brak zatwierdzonych lub wyłączonych kont.</Text>
      ) : (
        approved.map((user) => renderUserRow(user, 'list'))
      )}

      <Text style={styles.footerNote}>Tylko admin widzi ten ekran.</Text>
    </ScrollView>
  );
}
