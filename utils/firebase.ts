import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  getAuth,
  initializeAuth,
  // Metro resolves the RN build of firebase/auth, which exports this helper.
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore — typy pakietu `firebase/auth` w Node nie zawsze widzą eksport RN
  getReactNativePersistence,
} from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { FirebaseStorage, getStorage } from 'firebase/storage';

export type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
};

type Extra = {
  firebase?: Partial<FirebaseWebConfig>;
  adminEmail?: string;
};

function readExtra(): Extra {
  return (Constants.expoConfig?.extra ?? {}) as Extra;
}

export function getFirebaseConfig(): FirebaseWebConfig | null {
  const cfg = readExtra().firebase;
  if (!cfg?.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) {
    return null;
  }
  return {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() != null;
}

let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

function getOrInitApp(): FirebaseApp {
  const config = getFirebaseConfig();
  if (!config) {
    throw new Error('Firebase nie jest skonfigurowany. Uzupełnij extra.firebase w app.json.');
  }
  if (getApps().length) return getApp();
  return initializeApp(config);
}

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  const app = getOrInitApp();
  try {
    authInstance = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    authInstance = getAuth(app);
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  if (dbInstance) return dbInstance;
  dbInstance = getFirestore(getOrInitApp());
  return dbInstance;
}

export function getFirebaseStorage(): FirebaseStorage {
  if (storageInstance) return storageInstance;
  storageInstance = getStorage(getOrInitApp());
  return storageInstance;
}
