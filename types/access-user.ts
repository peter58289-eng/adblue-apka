export type AccessStatus = 'pending' | 'active' | 'disabled';

export type AccessUser = {
  id: string;
  email: string;
  displayName: string;
  /** Zgodność wsteczna — true tylko przy status === 'active'. */
  active: boolean;
  status: AccessStatus;
  createdAt: string;
  updatedAt: string;
  /** Ostatnie uruchomienie aplikacji (ISO). Puste = jeszcze nie otwierał po update. */
  lastSeenAt: string | null;
};
