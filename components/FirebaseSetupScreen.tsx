import { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { ADMIN_EMAIL } from '../config/auth';
import { useAppTheme } from '../contexts/AppThemeContext';
import { createAuthStyles } from '../styles/auth-styles';

export function FirebaseSetupScreen() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createAuthStyles(colors), [colors]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 20 }}>
      <View style={styles.card}>
        <Text style={styles.brand}>MyAdBlue Asystent</Text>
        <Text style={styles.title}>Konfiguracja Firebase</Text>
        <Text style={styles.subtitle}>
          Logowanie jest już w aplikacji, ale trzeba uzupełnić dane projektu Firebase w{' '}
          <Text style={{ fontWeight: '700' }}>app.json → extra.firebase</Text>.
        </Text>
        <Text style={styles.infoText}>
          1. Utwórz projekt w konsoli Firebase{'\n'}
          2. Włącz Authentication → Email/Password + Email link{'\n'}
          3. Utwórz Firestore i wklej reguły z pliku firestore.rules{'\n'}
          4. Skopiuj konfigurację web do app.json{'\n'}
          5. Admin: {ADMIN_EMAIL}
        </Text>
        <Text style={styles.subtitle}>Szczegóły: plik FIREBASE_SETUP.md w repozytorium.</Text>
      </View>
    </ScrollView>
  );
}
