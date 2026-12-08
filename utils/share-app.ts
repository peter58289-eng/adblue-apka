import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

const LAST_APK_URI_KEY = 'adblue.share.lastApkUri';
const LAST_APK_NAME_KEY = 'adblue.share.lastApkName';

export type SavedApkRef = {
  uri: string;
  name: string;
};

export async function getSavedApkRef(): Promise<SavedApkRef | null> {
  const [uri, name] = await Promise.all([
    AsyncStorage.getItem(LAST_APK_URI_KEY),
    AsyncStorage.getItem(LAST_APK_NAME_KEY),
  ]);
  if (!uri) return null;
  return { uri, name: name || 'MyAdBlue-Asystent.apk' };
}

async function rememberApk(uri: string, name: string): Promise<void> {
  await AsyncStorage.multiSet([
    [LAST_APK_URI_KEY, uri],
    [LAST_APK_NAME_KEY, name],
  ]);
}

/** Wybierz plik APK z telefonu (jak przy ręcznym wysyłaniu). */
export async function pickApkFile(): Promise<SavedApkRef | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.android.package-archive',
      'application/octet-stream',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const name = asset.name?.toLowerCase().endsWith('.apk')
    ? asset.name
    : `${asset.name || 'MyAdBlue-Asystent'}.apk`;
  const ref = { uri: asset.uri, name };
  await rememberApk(ref.uri, ref.name);
  return ref;
}

/** Udostępnij APK przez WhatsApp / e-mail / Messenger itd. */
export async function shareApkFile(apk?: SavedApkRef | null): Promise<SavedApkRef> {
  const selected = apk ?? (await pickApkFile());
  if (!selected) {
    throw new Error('Nie wybrano pliku APK.');
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Udostępnianie plików nie jest dostępne na tym urządzeniu.');
  }
  await Sharing.shareAsync(selected.uri, {
    mimeType: 'application/vnd.android.package-archive',
    dialogTitle: 'Wyślij MyAdBlue Asystent',
    UTI: 'public.data',
  });
  return selected;
}

/** Wiadomość tekstowa z instrukcją (gdy wolisz najpierw napisać, a APK dołączyć osobno). */
export async function shareInstallMessage(): Promise<void> {
  const message =
    'Cześć! Wysyłam aplikację MyAdBlue Asystent.\n\n' +
    '1. Zainstaluj plik APK (włącz instalację z nieznanych źródeł, jeśli Android o to poprosi).\n' +
    '2. Otwórz apkę i zaloguj się: imię i nazwisko + e-mail.\n' +
    '3. Po zalogowaniu poczekaj na zatwierdzenie dostępu przeze mnie.\n';

  await Share.share({
    message,
    title: 'MyAdBlue Asystent',
  });
}
