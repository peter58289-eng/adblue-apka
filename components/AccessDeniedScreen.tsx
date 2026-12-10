import { useMemo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAuthStyles } from '../styles/auth-styles';

export function AccessDeniedScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAuthStyles(colors), [colors]);
  const { email, access, signOut, refreshAccess, accessLoading } = useAuth();

  const isPending = access?.status === 'pending';
  const isDisabled = access?.status === 'disabled';

  const title = isPending ? 'Oczekiwanie na dostęp' : 'Brak dostępu';
  const reason = isPending
    ? 'Twoje zgłoszenie trafiło do administratora. Gdy zatwierdzi dostęp, wejdziesz automatycznie — możesz też kliknąć „Sprawdź ponownie”.'
    : isDisabled
      ? 'Twoje konto jest wyłączone przez administratora. Dostęp został odcięty na żywo.'
      : 'Nie udało się potwierdzić dostępu. Spróbuj zalogować się ponownie.';

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.brand}>MyAdBlue Asystent</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{reason}</Text>
        {access?.displayName ? (
          <Text style={styles.infoText}>
            {access.displayName}
            {email ? ` · ${email}` : ''}
          </Text>
        ) : email ? (
          <Text style={styles.infoText}>Zalogowano jako: {email}</Text>
        ) : null}

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => void refreshAccess()}
          disabled={accessLoading}
          accessibilityRole="button">
          <Text style={styles.primaryBtnText}>Sprawdź ponownie</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} onPress={() => void signOut()}>
          <Text style={styles.dangerBtnText}>Wyloguj</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
