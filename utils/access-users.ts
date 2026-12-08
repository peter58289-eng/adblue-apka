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

import { normalizeEmail } from '../config/auth';
import { AccessUser } from '../types/access-user';
import { getFirebaseDb } from './firebase';

const COLLECTION = 'allowedUsers';

function docIdForEmail(email: string): string {
  return normalizeEmail(email).replace(/[^a-z0-9@._+-]/gi, '_');
}

function mapDoc(id: string, data: Record<string, unknown>): AccessUser {
  const createdAt = data.createdAt;
  const updatedAt = data.updatedAt;
  return {
    id,
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    active: data.active !== false,
    createdAt:
      createdAt && typeof createdAt === 'object' && 'toDate' in createdAt
        ? (createdAt as { toDate: () => Date }).toDate().toISOString()
        : String(createdAt ?? ''),
    updatedAt:
      updatedAt && typeof updatedAt === 'object' && 'toDate' in updatedAt
        ? (updatedAt as { toDate: () => Date }).toDate().toISOString()
        : String(updatedAt ?? ''),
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
  active?: boolean;
}): Promise<AccessUser> {
  const email = normalizeEmail(input.email);
  const id = docIdForEmail(email);
  const ref = doc(getFirebaseDb(), COLLECTION, id);
  const existing = await getDoc(ref);
  const active = input.active ?? true;
  const displayName = input.displayName.trim();

  await setDoc(
    ref,
    {
      email,
      displayName,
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
    active,
    createdAt: existing.exists()
      ? mapDoc(id, existing.data() as Record<string, unknown>).createdAt
      : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function setAccessUserActive(email: string, active: boolean): Promise<void> {
  const id = docIdForEmail(email);
  await setDoc(
    doc(getFirebaseDb(), COLLECTION, id),
    { active, updatedAt: serverTimestamp() },
    { merge: true },
  );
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
      users.sort((a, b) => a.displayName.localeCompare(b.displayName, 'pl') || a.email.localeCompare(b.email));
      onChange(users);
    },
    (err) => onError?.(err),
  );
}

export async function ensureAdminAccessRecord(email: string, displayName: string): Promise<void> {
  const existing = await getAccessUser(email);
  if (existing) {
    if (!existing.active) {
      await setAccessUserActive(email, true);
    }
    return;
  }
  await upsertAccessUser({
    email,
    displayName: displayName.trim() || 'Administrator',
    active: true,
  });
}
