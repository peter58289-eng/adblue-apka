import Constants from 'expo-constants';

const EXTRA_ADMIN = (Constants.expoConfig?.extra as { adminEmail?: string } | undefined)?.adminEmail;

/** E-mail administratora — tylko to konto widzi ekran „Dostęp do aplikacji”. */
export const ADMIN_EMAIL = (EXTRA_ADMIN?.trim() || 'peter58289@gmail.com').toLowerCase();

/** Imię i nazwisko z rejestracji — używane przy pierwszym sync dostępu. */
export const DISPLAY_NAME_KEY = 'adblue.auth.displayName';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return normalizeEmail(email) === normalizeEmail(ADMIN_EMAIL);
}
