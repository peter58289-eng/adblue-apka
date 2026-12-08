import { useMemo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { useAuth } from '../contexts/AuthContext';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAuthStyles } from '../styles/auth-styles';

export function AccessDeniedScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAuthStyles(colors), [colors]);
  const { email, access, signOut, refreshAccess, accessLoading } = useAuth();

  const reason =
    access && !access.active
      ? 'Twoje konto jest wyłączone przez administratora.'
      : 'Ten e-mail nie ma jeszcze dostępu. Poproś administratora o dodanie Cię na listę.';

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.brand}>MyAdBlue Asystent</Text>
        <Text style={styles.title}>Brak dostępu</Text>
        <Text style={styles.subtitle}>{reason}</Text>
        {email ? <Text style={styles.infoText}>Zalogowano jako: {email}</Text> : null}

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
