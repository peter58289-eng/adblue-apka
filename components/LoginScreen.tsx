import Constants from 'expo-constants';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAuthStyles } from '../styles/auth-styles';

const APP_VERSION = Constants.expoConfig?.version ?? '1.2.0';

type Mode = 'login' | 'register';

export function LoginScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAuthStyles(colors), [colors]);
  const { register, signIn, resetPassword, error, clearError } = useAuth();

  const [mode, setMode] = useState<Mode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const canSubmit =
    email.trim().includes('@') &&
    password.length >= 6 &&
    (mode === 'login' || displayName.trim().length >= 2);

  const onSubmit = async () => {
    clearError();
    setBusy(true);
    try {
      if (mode === 'register') {
        await register(email, password, displayName);
      } else {
        await signIn(email, password);
      }
    } catch {
      // error mapped in context
    } finally {
      setBusy(false);
    }
  };

  const onForgotPassword = async () => {
    clearError();
    if (!email.trim().includes('@')) {
      Alert.alert('Reset hasła', 'Najpierw wpisz adres e-mail w polu powyżej.');
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email);
      Alert.alert(
        'Sprawdź skrzynkę',
        `Wysłaliśmy link do resetu hasła na ${email.trim().toLowerCase()}.`,
      );
    } catch {
      // error mapped in context
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <View style={styles.card}>
          <Text style={styles.brand}>MyAdBlue Asystent</Text>
          <Text style={styles.title}>{mode === 'login' ? 'Logowanie' : 'Rejestracja'}</Text>
          <Text style={styles.subtitle}>
            {mode === 'login'
              ? 'Wpisz e-mail i hasło. Dostęp do aplikacji działa dopiero po zatwierdzeniu przez administratora.'
              : 'Podaj imię i nazwisko, e-mail oraz hasło (min. 6 znaków). Po rejestracji konto czeka na zatwierdzenie.'}
          </Text>

          {mode === 'register' ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.label}>Imię i nazwisko</Text>
              <TextInput
                style={styles.input}
                autoCapitalize="words"
                autoCorrect={false}
                placeholder="Jan Kowalski"
                placeholderTextColor={colors.placeholder}
                value={displayName}
                onChangeText={setDisplayName}
                editable={!busy}
              />
            </View>
          ) : null}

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

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Hasło</Text>
            <TextInput
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Min. 6 znaków"
              placeholderTextColor={colors.placeholder}
              value={password}
              onChangeText={setPassword}
              editable={!busy}
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, (busy || !canSubmit) && styles.primaryBtnDisabled]}
            onPress={() => void onSubmit()}
            disabled={busy || !canSubmit}
            accessibilityRole="button">
            {busy ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === 'login' ? 'Zaloguj' : 'Zarejestruj'}
              </Text>
            )}
          </TouchableOpacity>

          {mode === 'login' ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => void onForgotPassword()}
              disabled={busy}
              accessibilityRole="button">
              <Text style={styles.secondaryBtnText}>Nie pamiętam hasła</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => {
              clearError();
              setMode(mode === 'login' ? 'register' : 'login');
            }}
            disabled={busy}
            accessibilityRole="button">
            <Text style={styles.secondaryBtnText}>
              {mode === 'login' ? 'Nie mam konta — rejestracja' : 'Mam już konto — logowanie'}
            </Text>
          </TouchableOpacity>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Text style={[styles.footerNote, { marginTop: 16, textAlign: 'center' }]}>
            Wersja {APP_VERSION}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
