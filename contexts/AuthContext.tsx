import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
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

import { ADMIN_EMAIL, DISPLAY_NAME_KEY, isAdminEmail, normalizeEmail } from '../config/auth';
import { AccessUser } from '../types/access-user';
import {
  subscribeAccessUser,
  syncAccessAfterLogin,
  touchLastSeen,
} from '../utils/access-users';
import { getFirebaseAuth, isFirebaseConfigured } from '../utils/firebase';

type AuthStatus = 'loading' | 'needs_config' | 'signed_out' | 'signed_in';

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  email: string | null;
  isAdmin: boolean;
  access: AccessUser | null;
  accessLoading: boolean;
  hasAppAccess: boolean;
  error: string | null;
  clearError: () => void;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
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
    case 'auth/missing-password':
      return 'Podaj hasło.';
    case 'auth/weak-password':
      return 'Hasło jest za słabe (min. 6 znaków).';
    case 'auth/email-already-in-use':
      return 'Ten e-mail ma już konto — zaloguj się hasłem.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Błędny e-mail lub hasło.';
    case 'auth/too-many-requests':
      return 'Za dużo prób. Poczekaj chwilę i spróbuj ponownie.';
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() =>
    isFirebaseConfigured() ? 'loading' : 'needs_config',
  );
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<AccessUser | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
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
      const storedName = ((await AsyncStorage.getItem(DISPLAY_NAME_KEY)) ?? '').trim();
      const displayName = storedName || current.displayName || '';
      const record = await syncAccessAfterLogin(email, displayName);
      setAccess(record);
      if (record.status === 'active' || record.status === 'disabled') {
        await AsyncStorage.removeItem(DISPLAY_NAME_KEY);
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

  // Sync + nasłuchiwanie statusu dostępu na żywo.
  useEffect(() => {
    if (status !== 'signed_in' || !user?.email) {
      setAccess(null);
      setAccessLoading(false);
      return;
    }

    const email = normalizeEmail(user.email);
    let unsub: (() => void) | undefined;
    let cancelled = false;

    setAccessLoading(true);

    void (async () => {
      try {
        const storedName = ((await AsyncStorage.getItem(DISPLAY_NAME_KEY)) ?? '').trim();
        const displayName = storedName || user.displayName || '';
        const record = await syncAccessAfterLogin(email, displayName);
        if (cancelled) return;
        setAccess(record);
        if (record.status === 'active' || record.status === 'disabled') {
          await AsyncStorage.removeItem(DISPLAY_NAME_KEY);
        }
      } catch (err) {
        if (!cancelled) {
          setError(mapAuthError(err));
          setAccess(null);
          setAccessLoading(false);
        }
        return;
      }

      if (cancelled) return;

      unsub = subscribeAccessUser(
        email,
        (next) => {
          setAccess(next);
          setAccessLoading(false);
        },
        (err) => {
          setError(mapAuthError(err));
          setAccessLoading(false);
        },
      );
    })();

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [status, user?.email, user?.displayName]);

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

  const register = useCallback(async (rawEmail: string, password: string, rawName: string) => {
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
    if (password.length < 6) {
      setError('Hasło musi mieć co najmniej 6 znaków.');
      throw new Error('weak-password');
    }

    try {
      const auth = getFirebaseAuth();
      await AsyncStorage.setItem(DISPLAY_NAME_KEY, displayName);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });
    } catch (err) {
      setError(mapAuthError(err));
      throw err;
    }
  }, []);

  const signIn = useCallback(async (rawEmail: string, password: string) => {
    setError(null);
    const email = normalizeEmail(rawEmail);
    if (!email.includes('@')) {
      setError('Podaj prawidłowy adres e-mail.');
      throw new Error('invalid-email');
    }
    if (!password) {
      setError('Podaj hasło.');
      throw new Error('missing-password');
    }

    try {
      await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
    } catch (err) {
      setError(mapAuthError(err));
      throw err;
    }
  }, []);

  const resetPassword = useCallback(async (rawEmail: string) => {
    setError(null);
    const email = normalizeEmail(rawEmail);
    if (!email.includes('@')) {
      setError('Podaj prawidłowy adres e-mail.');
      throw new Error('invalid-email');
    }
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email);
    } catch (err) {
      setError(mapAuthError(err));
      throw err;
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    await firebaseSignOut(getFirebaseAuth());
    setAccess(null);
    await AsyncStorage.removeItem(DISPLAY_NAME_KEY);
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
      error,
      clearError: () => setError(null),
      register,
      signIn,
      resetPassword,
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
      error,
      register,
      signIn,
      resetPassword,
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
