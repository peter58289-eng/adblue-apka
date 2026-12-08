import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { getDownloadURL, getMetadata, ref, uploadBytes } from 'firebase/storage';
import { Platform, Share } from 'react-native';

import { getFirebaseStorage } from './firebase';

export const APP_APK_FILE_NAME = 'MyAdBlue-Asystent.apk';
export const APP_APK_STORAGE_PATH = `releases/${APP_APK_FILE_NAME}`;

const LOCAL_VERSION_KEY = 'adblue.share.apkRemoteUpdated';

export const INSTALL_SHARE_MESSAGE =
  'Cześć! Wysyłam aplikację MyAdBlue Asystent.\n\n' +
  '1. Zainstaluj dołączony plik APK (włącz instalację z nieznanych źródeł, jeśli Android o to poprosi).\n' +
  '2. Otwórz apkę i zaloguj się: imię i nazwisko + e-mail.\n' +
  '3. Po zalogowaniu poczekaj na zatwierdzenie dostępu przeze mnie (jeśli jeszcze nie masz dostępu).\n';

export type SavedApkRef = {
  uri: string;
  name: string;
  source: 'cloud' | 'local';
  updatedAt?: string;
};

function localApkPath(): string {
  const base = FileSystem.documentDirectory;
  if (!base) {
    throw new Error('Brak katalogu dokumentów na urządzeniu.');
  }
  return `${base}releases/${APP_APK_FILE_NAME}`;
}

async function ensureReleaseDir(): Promise<void> {
  const base = FileSystem.documentDirectory;
  if (!base) return;
  await FileSystem.makeDirectoryAsync(`${base}releases`, { intermediates: true });
}

async function getLocalApkIfPresent(): Promise<SavedApkRef | null> {
  const uri = localApkPath();
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) return null;
  const updatedAt = (await AsyncStorage.getItem(LOCAL_VERSION_KEY)) ?? undefined;
  return { uri, name: APP_APK_FILE_NAME, source: 'cloud', updatedAt };
}

/** Status APK trzymanego w Firebase Storage (dla admina). */
export async function getRemoteApkInfo(): Promise<{ updatedAt: string; size: number } | null> {
  try {
    const meta = await getMetadata(ref(getFirebaseStorage(), APP_APK_STORAGE_PATH));
    return {
      updatedAt: meta.updated || meta.timeCreated || '',
      size: meta.size,
    };
  } catch {
    return null;
  }
}

export async function getSavedApkRef(): Promise<SavedApkRef | null> {
  return getLocalApkIfPresent();
}

/** Admin: wybierz APK z telefonu i wgraj do aplikacji (Firebase Storage). */
export async function uploadApkIntoApp(): Promise<SavedApkRef> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.android.package-archive',
      'application/octet-stream',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) {
    throw new Error('Nie wybrano pliku APK.');
  }

  const asset = result.assets[0];
  const response = await fetch(asset.uri);
  const blob = await response.blob();
  const storageRef = ref(getFirebaseStorage(), APP_APK_STORAGE_PATH);
  await uploadBytes(storageRef, blob, {
    contentType: 'application/vnd.android.package-archive',
    customMetadata: {
      originalName: asset.name || APP_APK_FILE_NAME,
    },
  });

  await ensureReleaseDir();
  const dest = localApkPath();
  await FileSystem.deleteAsync(dest, { idempotent: true });
  await FileSystem.copyAsync({ from: asset.uri, to: dest });

  const meta = await getMetadata(storageRef);
  const updatedAt = meta.updated || new Date().toISOString();
  await AsyncStorage.setItem(LOCAL_VERSION_KEY, updatedAt);

  return {
    uri: dest,
    name: APP_APK_FILE_NAME,
    source: 'cloud',
    updatedAt,
  };
}

/** Pobierz najnowszy APK z chmury do telefonu (cache), jeśli trzeba. */
export async function ensureApkReadyForShare(): Promise<SavedApkRef> {
  const storageRef = ref(getFirebaseStorage(), APP_APK_STORAGE_PATH);
  let remoteUpdated = '';
  try {
    const meta = await getMetadata(storageRef);
    remoteUpdated = meta.updated || meta.timeCreated || '';
  } catch {
    throw new Error(
      'Brak APK w aplikacji. Najpierw użyj „Wgraj najnowszy APK”, żeby dodać plik raz.',
    );
  }

  await ensureReleaseDir();
  const dest = localApkPath();
  const localInfo = await FileSystem.getInfoAsync(dest);
  const localVersion = (await AsyncStorage.getItem(LOCAL_VERSION_KEY)) ?? '';

  if (!localInfo.exists || !localVersion || localVersion !== remoteUpdated) {
    const url = await getDownloadURL(storageRef);
    await FileSystem.deleteAsync(dest, { idempotent: true });
    const downloaded = await FileSystem.downloadAsync(url, dest);
    if (downloaded.status !== 200) {
      throw new Error('Nie udało się pobrać APK z chmury.');
    }
    await AsyncStorage.setItem(LOCAL_VERSION_KEY, remoteUpdated);
  }

  return {
    uri: dest,
    name: APP_APK_FILE_NAME,
    source: 'cloud',
    updatedAt: remoteUpdated,
  };
}

function buildInstallMessage(recipientName?: string): string {
  const hello = recipientName?.trim()
    ? `Cześć ${recipientName.trim()}!`
    : 'Cześć!';
  return (
    `${hello} Wysyłam aplikację MyAdBlue Asystent.\n\n` +
    '1. Zainstaluj dołączony plik APK (włącz instalację z nieznanych źródeł, jeśli Android o to poprosi).\n' +
    '2. Otwórz apkę i zaloguj się: imię i nazwisko + e-mail.\n' +
    '3. Po zalogowaniu poczekaj na zatwierdzenie dostępu przeze mnie (jeśli jeszcze nie masz dostępu).\n'
  );
}

/** Wyślij APK razem z instrukcją; opcjonalnie od razu na wskazany e-mail. */
async function shareApkWithInstructions(
  apkUri: string,
  options?: { email?: string; recipientName?: string },
): Promise<void> {
  const message = buildInstallMessage(options?.recipientName);
  const email = options?.email ? options.email.trim().toLowerCase() : '';
  const subject = 'MyAdBlue Asystent — instalacja';

  if (Platform.OS === 'android') {
    const contentUri = await FileSystem.getContentUriAsync(apkUri);
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.SEND', {
        type: 'application/vnd.android.package-archive',
        extra: {
          'android.intent.extra.SUBJECT': subject,
          'android.intent.extra.TEXT': message,
          'android.intent.extra.STREAM': contentUri,
          ...(email
            ? {
                'android.intent.extra.EMAIL': [email],
              }
            : {}),
        },
        flags: 1,
      });
      return;
    } catch {
      // fallback poniżej
    }
  }

  if (Platform.OS === 'ios') {
    await Share.share({
      title: subject,
      message: email ? `${message}\n\nDo: ${email}` : message,
      url: apkUri,
    });
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Udostępnianie plików nie jest dostępne na tym urządzeniu.');
  }
  // Ostateczny fallback: najpierw instrukcja, zaraz potem plik.
  await Share.share({
    title: subject,
    message: email ? `${message}\n\nDo: ${email}` : message,
  });
  await Sharing.shareAsync(apkUri, {
    mimeType: 'application/vnd.android.package-archive',
    dialogTitle: email ? `Wyślij APK na ${email}` : 'Wyślij plik APK MyAdBlue Asystent',
    UTI: 'public.data',
  });
}

/** Jedno kliknięcie: APK + instrukcja (WhatsApp / e-mail / Messenger). */
export async function shareAppApk(): Promise<SavedApkRef> {
  const apk = await ensureApkReadyForShare();
  await shareApkWithInstructions(apk.uri);
  return apk;
}

/** APK + instrukcja od razu na podany e-mail (otwiera pocztę z adresatem). */
export async function shareAppApkToEmail(
  email: string,
  recipientName?: string,
): Promise<SavedApkRef> {
  const apk = await ensureApkReadyForShare();
  await shareApkWithInstructions(apk.uri, { email, recipientName });
  return apk;
}

/** Awaryjnie: wybierz APK z telefonu i wyślij z instrukcją (bez wgrywania do chmury). */
export async function pickAndShareApkOnce(): Promise<void> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.android.package-archive',
      'application/octet-stream',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return;
  await shareApkWithInstructions(result.assets[0].uri);
}

export async function shareInstallMessage(): Promise<void> {
  await Share.share({
    message: buildInstallMessage(),
    title: 'MyAdBlue Asystent',
  });
}
