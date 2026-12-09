import Constants from 'expo-constants';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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

const APP_VERSION = Constants.expoConfig?.version ?? '1.1.3';

export function LoginScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAuthStyles(colors), [colors]);
  const { sendLoginLink, completeLoginWithLink, linkSentTo, error, clearError } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(linkSentTo ?? '');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPaste, setShowPaste] = useState(Boolean(linkSentTo));

  const canSend = displayName.trim().length >= 2 && email.trim().includes('@');

  const onSend = async () => {
    clearError();
    setBusy(true);
    try {
      await sendLoginLink(email, displayName);
      setShowPaste(true);
    } catch {
      // error mapped in context
    } finally {
      setBusy(false);
    }
  };

  const onComplete = async () => {
    clearError();
    setBusy(true);
    try {
      await completeLoginWithLink(email || linkSentTo || '', displayName, link);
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
          <Text style={styles.title}>Logowanie</Text>
          <Text style={styles.subtitle}>
            Podaj imię i nazwisko oraz e-mail. Wyślemy link do logowania — bez hasła. Po
            pierwszym logowaniu Twoje konto trafi do listy oczekujących, aż administrator je
            zatwierdzi.
          </Text>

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
            style={[styles.primaryBtn, (busy || !canSend) && styles.primaryBtnDisabled]}
            onPress={() => void onSend()}
            disabled={busy || !canSend}
            accessibilityRole="button">
            {busy && !showPaste ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {linkSentTo ? 'Wyślij link ponownie' : 'Wyślij link logowania'}
              </Text>
            )}
          </TouchableOpacity>

          {linkSentTo ? (
            <Text style={styles.infoText}>
              Link wysłany na {linkSentTo}. Otwórz go na tym telefonie albo skopiuj z maila i wklej
              poniżej.
            </Text>
          ) : null}

          {showPaste || linkSentTo ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.label}>Wklej link z e-maila</Text>
              <TextInput
                style={[styles.input, { minHeight: 88, textAlignVertical: 'top' }]}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="https://..."
                placeholderTextColor={colors.placeholder}
                value={link}
                onChangeText={setLink}
                editable={!busy}
              />
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  (busy || !link.trim() || !canSend) && styles.primaryBtnDisabled,
                ]}
                onPress={() => void onComplete()}
                disabled={busy || !link.trim() || !canSend}
                accessibilityRole="button">
                {busy ? (
                  <ActivityIndicator color={colors.textInverse} />
                ) : (
                  <Text style={styles.primaryBtnText}>Zaloguj linkiem</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => setShowPaste(true)}>
              <Text style={styles.secondaryBtnText}>Mam już link — wklej</Text>
            </TouchableOpacity>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Text style={[styles.footerNote, { marginTop: 16, textAlign: 'center' }]}>
            Wersja {APP_VERSION}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
