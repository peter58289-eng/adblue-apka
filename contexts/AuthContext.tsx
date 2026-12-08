import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import {
  User,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';

import {
  ADMIN_EMAIL,
  EMAIL_FOR_LINK_KEY,
  NAME_FOR_LINK_KEY,
  isAdminEmail,
  normalizeEmail,
} from '../config/auth';
import { AccessUser } from '../types/access-user';
import { syncAccessAfterLogin, touchLastSeen } from '../utils/access-users';
import { getFirebaseAuth, getFirebaseConfig, isFirebaseConfigured } from '../utils/firebase';

type AuthStatus = 'loading' | 'needs_config' | 'signed_out' | 'signed_in';

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  email: string | null;
  isAdmin: boolean;
  access: AccessUser | null;
  accessLoading: boolean;
  hasAppAccess: boolean;
  linkSentTo: string | null;
  error: string | null;
  clearError: () => void;
  sendLoginLink: (email: string, displayName: string) => Promise<void>;
  completeLoginWithLink: (email: string, displayName: string, link: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccess: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function mapAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: string }).code) : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Nieprawidłowy adres e-mail.';
    case 'auth/invalid-action-code':
      return 'Link jest nieprawidłowy lub wygasł. Wyślij nowy.';
    case 'auth/expired-action-code':
      return 'Link wygasł. Wyślij nowy.';
    case 'auth/missing-email':
      return 'Podaj e-mail, na który wysłano link.';
    case 'auth/network-request-failed':
      return 'Brak połączenia z internetem.';
    case 'auth/quota-exceeded':
      return 'Limit wysyłki e-maili wyczerpany. Spróbuj później.';
    case 'permission-denied':
      return 'Brak uprawnień do zapisu w Firestore. Opublikuj nowe reguły z pliku firestore.rules.';
    default:
      return error instanceof Error ? error.message : 'Nie udało się zalogować.';
  }
}

async function finishEmailLinkSignIn(email: string, link: string): Promise<void> {
  const auth = getFirebaseAuth();
  if (!isSignInWithEmailLink(auth, link)) {
    throw Object.assign(new Error('To nie jest poprawny link logowania.'), {
      code: 'auth/invalid-action-code',
    });
  }
  await signInWithEmailLink(auth, normalizeEmail(email), link);
  await AsyncStorage.removeItem(EMAIL_FOR_LINK_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() =>
    isFirebaseConfigured() ? 'loading' : 'needs_config',
  );
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<AccessUser | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshAccess = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current?.email) {
      setAccess(null);
      return;
    }
    setAccessLoading(true);
    try {
      const email = normalizeEmail(current.email);
      const storedName = ((await AsyncStorage.getItem(NAME_FOR_LINK_KEY)) ?? '').trim();
      const displayName = storedName || current.displayName || '';
      const record = await syncAccessAfterLogin(email, displayName);
      setAccess(record);
      if (record.status === 'active' || record.status === 'disabled') {
        await AsyncStorage.removeItem(NAME_FOR_LINK_KEY);
      }
    } catch (err) {
      setError(mapAuthError(err));
      setAccess(null);
    } finally {
      setAccessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setStatus('needs_config');
      return;
    }

    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (next) => {
      setUser(next);
      setStatus(next ? 'signed_in' : 'signed_out');
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (status !== 'signed_in' || !user?.email) {
      setAccess(null);
      setAccessLoading(false);
      return;
    }
    setAccessLoading(true);
    void refreshAccess();
  }, [status, user?.email, refreshAccess]);

  // Oznacz „ostatnio używał” po wejściu do apki i po powrocie z tła.
  useEffect(() => {
    if (status !== 'signed_in' || !user?.email) return;
    const email = normalizeEmail(user.email);

    const markSeen = () => {
      void touchLastSeen(email).catch(() => {
        // Brak reguł / offline — nie blokuj UI.
      });
    };

    markSeen();

    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') markSeen();
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => sub.remove();
  }, [status, user?.email]);

  useEffect(() => {
    if (!isFirebaseConfigured()) return;

    const handleUrl = async (url: string | null) => {
      if (!url) return;
      try {
        const auth = getFirebaseAuth();
        if (!isSignInWithEmailLink(auth, url)) return;
        const stored = (await AsyncStorage.getItem(EMAIL_FOR_LINK_KEY)) ?? '';
        if (!stored) {
          setError('Otwórz aplikację, wpisz imię, nazwisko i e-mail, a potem wklej link z wiadomości.');
          setLinkSentTo(null);
          setStatus((s) => (s === 'signed_in' ? s : 'signed_out'));
          return;
        }
        await finishEmailLinkSignIn(stored, url);
        setLinkSentTo(null);
        setError(null);
      } catch (err) {
        setError(mapAuthError(err));
      }
    };

    void Linking.getInitialURL().then((url) => void handleUrl(url));
    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleUrl(url);
    });
    return () => sub.remove();
  }, []);

  const sendLoginLink = useCallback(async (rawEmail: string, rawName: string) => {
    setError(null);
    const displayName = rawName.trim();
    const email = normalizeEmail(rawEmail);
    if (displayName.length < 2) {
      setError('Podaj imię i nazwisko.');
      throw new Error('invalid-name');
    }
    if (!email.includes('@')) {
      setError('Podaj prawidłowy adres e-mail.');
      throw new Error('invalid-email');
    }

    const config = getFirebaseConfig();
    if (!config) {
      setError('Firebase nie jest skonfigurowany.');
      throw new Error('needs-config');
    }

    try {
      const auth = getFirebaseAuth();
      await AsyncStorage.setItem(EMAIL_FOR_LINK_KEY, email);
      await AsyncStorage.setItem(NAME_FOR_LINK_KEY, displayName);
      await sendSignInLinkToEmail(auth, email, {
        url: `https://${config.authDomain}`,
        handleCodeInApp: true,
        iOS: { bundleId: 'com.piotrsz.adblueapka' },
        android: {
          packageName: 'com.piotrsz.adblueapka',
          installApp: true,
          minimumVersion: '1',
        },
      });
      setLinkSentTo(email);
    } catch (err) {
      setError(mapAuthError(err));
      throw err;
    }
  }, []);

  const completeLoginWithLink = useCallback(
    async (rawEmail: string, rawName: string, link: string) => {
      setError(null);
      const displayName = rawName.trim();
      const email = normalizeEmail(rawEmail);
      if (displayName.length < 2) {
        setError('Podaj imię i nazwisko.');
        return;
      }
      if (!email) {
        setError('Podaj e-mail, na który wysłano link.');
        return;
      }
      if (!link.trim()) {
        setError('Wklej link z wiadomości e-mail.');
        return;
      }
      try {
        await AsyncStorage.setItem(EMAIL_FOR_LINK_KEY, email);
        await AsyncStorage.setItem(NAME_FOR_LINK_KEY, displayName);
        await finishEmailLinkSignIn(email, link.trim());
        setLinkSentTo(null);
      } catch (err) {
        setError(mapAuthError(err));
        throw err;
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    setError(null);
    await firebaseSignOut(getFirebaseAuth());
    setAccess(null);
    setLinkSentTo(null);
    await AsyncStorage.multiRemove([EMAIL_FOR_LINK_KEY, NAME_FOR_LINK_KEY]);
  }, []);

  const email = user?.email ? normalizeEmail(user.email) : null;
  const isAdmin = isAdminEmail(email);
  const hasAppAccess = Boolean(
    email && (isAdmin || (access?.status === 'active' && normalizeEmail(access.email) === email)),
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      email,
      isAdmin,
      access,
      accessLoading,
      hasAppAccess,
      linkSentTo,
      error,
      clearError: () => setError(null),
      sendLoginLink,
      completeLoginWithLink,
      signOut,
      refreshAccess,
    }),
    [
      status,
      user,
      email,
      isAdmin,
      access,
      accessLoading,
      hasAppAccess,
      linkSentTo,
      error,
      sendLoginLink,
      completeLoginWithLink,
      signOut,
      refreshAccess,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth musi być użyty wewnątrz AuthProvider.');
  }
  return ctx;
}

export { ADMIN_EMAIL };
