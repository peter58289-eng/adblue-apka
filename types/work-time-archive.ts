export const WORK_TIME_ARCHIVE_KEY = 'adblue-work-time-archive-v1';
export const WORK_TIME_PDF_REMINDER_KEY = 'adblue-work-time-pdf-reminder-v1';

export type WorkTimeArchiveEntry = {
  id: string;
  title: string;
  scope: string;
  periodLabel: string;
  fileUri: string;
  createdAt: string;
};

export type WorkTimeArchiveStorage = {
  version: 1;
  entries: WorkTimeArchiveEntry[];
};
