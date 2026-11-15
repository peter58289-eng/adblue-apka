export const FUELINGS_ARCHIVE_KEY = 'adblue-fuelings-archive-v1';

export type FuelingsArchiveEntry = {
  id: string;
  title: string;
  scope: string;
  periodLabel: string;
  fileUri: string;
  createdAt: string;
};

export type FuelingsArchiveStorage = {
  version: 1;
  entries: FuelingsArchiveEntry[];
};
