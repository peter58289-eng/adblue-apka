import Constants from 'expo-constants';

const EXTRA_ADMIN = (Constants.expoConfig?.extra as { adminEmail?: string } | undefined)?.adminEmail;

/** E-mail administratora — tylko to konto widzi ekran „Dostęp do aplikacji”. */
export const ADMIN_EMAIL = (EXTRA_ADMIN?.trim() || 'peter58289@gmail.com').toLowerCase();

export const EMAIL_FOR_LINK_KEY = 'adblue.auth.emailForLink';
export const NAME_FOR_LINK_KEY = 'adblue.auth.nameForLink';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return normalizeEmail(email) === normalizeEmail(ADMIN_EMAIL);
}
