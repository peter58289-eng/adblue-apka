import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';

import { isAdminEmail, normalizeEmail } from '../config/auth';
import { AccessStatus, AccessUser } from '../types/access-user';
import { getFirebaseDb } from './firebase';

const COLLECTION = 'allowedUsers';

function docIdForEmail(email: string): string {
  return normalizeEmail(email).replace(/[^a-z0-9@._+-]/gi, '_');
}

function timestampToIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return String(value ?? '');
}

function resolveStatus(data: Record<string, unknown>): AccessStatus {
  const raw = data.status;
  if (raw === 'pending' || raw === 'active' || raw === 'disabled') return raw;
  return data.active === false ? 'disabled' : 'active';
}

function mapDoc(id: string, data: Record<string, unknown>): AccessUser {
  const status = resolveStatus(data);
  return {
    id,
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    status,
    active: status === 'active',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function getAccessUser(email: string): Promise<AccessUser | null> {
  const id = docIdForEmail(email);
  const snap = await getDoc(doc(getFirebaseDb(), COLLECTION, id));
  if (!snap.exists()) return null;
  return mapDoc(snap.id, snap.data() as Record<string, unknown>);
}

export async function upsertAccessUser(input: {
  email: string;
  displayName: string;
  status?: AccessStatus;
}): Promise<AccessUser> {
  const email = normalizeEmail(input.email);
  const id = docIdForEmail(email);
  const ref = doc(getFirebaseDb(), COLLECTION, id);
  const existing = await getDoc(ref);
  const status = input.status ?? 'active';
  const displayName = input.displayName.trim();
  const active = status === 'active';

  await setDoc(
    ref,
    {
      email,
      displayName,
      status,
      active,
      updatedAt: serverTimestamp(),
      ...(existing.exists() ? {} : { createdAt: serverTimestamp() }),
    },
    { merge: true },
  );

  return {
    id,
    email,
    displayName,
    status,
    active,
    createdAt: existing.exists()
      ? mapDoc(id, existing.data() as Record<string, unknown>).createdAt
      : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function setAccessUserStatus(email: string, status: AccessStatus): Promise<void> {
  const id = docIdForEmail(email);
  await setDoc(
    doc(getFirebaseDb(), COLLECTION, id),
    {
      status,
      active: status === 'active',
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

/** @deprecated użyj setAccessUserStatus */
export async function setAccessUserActive(email: string, active: boolean): Promise<void> {
  await setAccessUserStatus(email, active ? 'active' : 'disabled');
}

export async function removeAccessUser(email: string): Promise<void> {
  await deleteDoc(doc(getFirebaseDb(), COLLECTION, docIdForEmail(email)));
}

export function subscribeAccessUsers(
  onChange: (users: AccessUser[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const q = query(collection(getFirebaseDb(), COLLECTION), orderBy('displayName'));
  return onSnapshot(
    q,
    (snap) => {
      const users = snap.docs.map((d) => mapDoc(d.id, d.data() as Record<string, unknown>));
      users.sort((a, b) => {
        const rank = (s: AccessStatus) => (s === 'pending' ? 0 : s === 'active' ? 1 : 2);
        const byStatus = rank(a.status) - rank(b.status);
        if (byStatus !== 0) return byStatus;
        return a.displayName.localeCompare(b.displayName, 'pl') || a.email.localeCompare(b.email);
      });
      onChange(users);
    },
    (err) => onError?.(err),
  );
}

export async function ensureAdminAccessRecord(email: string, displayName: string): Promise<void> {
  const existing = await getAccessUser(email);
  if (existing) {
    if (existing.status !== 'active') {
      await setAccessUserStatus(email, 'active');
    }
    return;
  }
  await upsertAccessUser({
    email,
    displayName: displayName.trim() || 'Administrator',
    status: 'active',
  });
}

/**
 * Po zalogowaniu: admin → active; nowa osoba → pending; disabled zostaje;
 * pending aktualizuje imię.
 */
export async function syncAccessAfterLogin(
  email: string,
  displayName: string,
): Promise<AccessUser> {
  const normalized = normalizeEmail(email);
  const name = displayName.trim();

  if (isAdminEmail(normalized)) {
    await ensureAdminAccessRecord(normalized, name || 'Administrator');
    const admin = await getAccessUser(normalized);
    if (!admin) {
      throw new Error('Nie udało się utworzyć konta administratora.');
    }
    return admin;
  }

  const existing = await getAccessUser(normalized);
  if (!existing) {
    return upsertAccessUser({
      email: normalized,
      displayName: name || 'Bez nazwy',
      status: 'pending',
    });
  }

  if (existing.status === 'disabled') {
    return existing;
  }

  if (existing.status === 'pending' && name && name !== existing.displayName) {
    return upsertAccessUser({
      email: normalized,
      displayName: name,
      status: 'pending',
    });
  }

  if (existing.status === 'active' && name && !existing.displayName.trim()) {
    return upsertAccessUser({
      email: normalized,
      displayName: name,
      status: 'active',
    });
  }

  return existing;
}
