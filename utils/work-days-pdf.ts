import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { WorkDay } from '../types/work-day';
import { saveWorkTimePdfToArchive } from './work-time-archive-storage';
import {
  WorkPeriodStats,
  biweeklyDrivingMinutesThroughDate,
  biweeklyStats,
  customPeriodStats,
  dayStats,
  formatDatePL,
  formatMinutesAsDecimalHours,
  formatMinutesAsDuration,
  monthlyStats,
  parseKm,
  weeklyStats,
} from './work-days-storage';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');
}

function placeText(day: WorkDay, kind: 'start' | 'end'): string {
  const p = kind === 'start' ? day.startPlace : day.endPlace;
  const parts = [p.address, p.country].filter((x) => x && x.trim());
  return parts.length > 0 ? parts.join(', ') : '—';
}

function buildStatsHtml(stats: WorkPeriodStats, title: string, allDays: WorkDay[]): string {
  const rows = stats.days
    .map((day) => {
      const biThrough = biweeklyDrivingMinutesThroughDate(allDays, day.date);
      const startKm = parseKm(day.startOdometerKm);
      const endKm = parseKm(day.endOdometerKm);
      const dist =
        startKm != null && endKm != null && endKm >= startKm
          ? Math.round((endKm - startKm) * 10) / 10
          : null;
      return `
      <tr>
        <td>${escapeHtml(formatDatePL(day.date))}</td>
        <td class="num">${escapeHtml(day.dailyPause || '—')}</td>
        <td class="num">${escapeHtml(day.startTime || '—')}${
          day.startOdometerKm
            ? `<br/><span class="muted">${escapeHtml(day.startOdometerKm)} km</span>`
            : ''
        }<br/><span class="muted">${escapeHtml(placeText(day, 'start'))}</span></td>
        <td class="num">${escapeHtml(day.endTime || '—')}${
          day.endOdometerKm
            ? `<br/><span class="muted">${escapeHtml(day.endOdometerKm)} km</span>`
            : ''
        }<br/><span class="muted">${escapeHtml(placeText(day, 'end'))}</span></td>
        <td class="num">${dist != null ? `${dist} km` : '—'}</td>
        <td class="num">${escapeHtml(day.dailyDriving || '—')}</td>
        <td class="num">${escapeHtml(day.workTime1 || day.workSum || '—')}</td>
        <td class="num">${escapeHtml(formatMinutesAsDuration(biThrough))}</td>
        <td>${escapeHtml((day.note || '').trim() || '—')}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8"/>
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10px; margin: 18px; }
    h1 { font-size: 16px; margin: 0 0 4px; }
    .sub { color: #64748b; margin-bottom: 12px; }
    .cards { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    .card { flex: 1; min-width: 100px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
    .card-label { font-size: 9px; color: #64748b; font-weight: 700; text-transform: uppercase; }
    .card-value { font-size: 14px; font-weight: 800; margin-top: 3px; color: #1e3a5f; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #e2e8f0; padding: 5px 6px; text-align: left; vertical-align: top; }
    th { background: #1e3a5f; color: #fff; font-size: 8px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .num { white-space: nowrap; }
    .muted { color: #64748b; font-size: 9px; }
    .footer { margin-top: 12px; font-size: 8px; color: #94a3b8; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="sub">Okres: ${escapeHtml(stats.label)} · wygenerowano ${escapeHtml(
    new Date().toLocaleString('pl-PL'),
  )}</p>
  <div class="cards">
    <div class="card"><div class="card-label">Dni pracy</div><div class="card-value">${stats.daysCount}</div></div>
    <div class="card"><div class="card-label">Jazda</div><div class="card-value">${escapeHtml(formatMinutesAsDuration(stats.drivingMinutes))} <span style="font-size:9px;color:#64748b">(${escapeHtml(formatMinutesAsDecimalHours(stats.drivingMinutes))} h)</span></div></div>
    <div class="card"><div class="card-label">Czas pracy</div><div class="card-value">${escapeHtml(formatMinutesAsDuration(stats.workSumMinutes))}</div></div>
    <div class="card"><div class="card-label">Pauzy</div><div class="card-value">${escapeHtml(formatMinutesAsDuration(stats.pauseMinutes))}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Data</th>
        <th>Pauza</th>
        <th>Start + km</th>
        <th>Koniec + km</th>
        <th>Dystans</th>
        <th>Jazda</th>
        <th>Praca</th>
        <th>II (2 tyg.)</th>
        <th>Notatki</th>
      </tr>
    </thead>
    <tbody>
      ${rows || '<tr><td colspan="9">Brak dni w wybranym okresie.</td></tr>'}
    </tbody>
  </table>
  <p class="footer">MyAdBlue Asystent — ewidencja czasu pracy (notatnik; nie zastępuje tachografu). II = suma jazdy narastająco w bloku 2 tygodni (poprzedni + bieżący, pon–niedz) do danego dnia włącznie; limit 90 h (WE 561/2006). Czasy w formacie H.MM.</p>
</body>
</html>`;
}

async function sharePdf(fileUri: string, title: string): Promise<void> {
  const uri = fileUri.startsWith('file://') ? fileUri : `file://${fileUri}`;
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: title,
      UTI: 'com.adobe.pdf',
    });
    return;
  }
  if (Platform.OS === 'ios') {
    await Share.share({ url: uri, title });
    return;
  }
  await Share.share({ message: title, url: uri, title });
}

export type WorkDaysPdfScope = 'day' | 'week' | 'month' | 'biweek' | 'custom';

export type WorkDaysPdfResult = {
  title: string;
  periodLabel: string;
  scope: WorkDaysPdfScope;
  fileUri: string;
};

export async function exportWorkDaysPdf(
  days: WorkDay[],
  scope: WorkDaysPdfScope,
  dateRef: string,
  customFrom?: string,
  customTo?: string,
  options?: { share?: boolean; archive?: boolean },
): Promise<WorkDaysPdfResult> {
  const share = options?.share !== false;
  const archive = options?.archive !== false;

  let stats: WorkPeriodStats;
  let title: string;

  if (scope === 'day') {
    stats = dayStats(days, dateRef);
    title = `Czas pracy — dzień ${stats.label}`;
  } else if (scope === 'week') {
    stats = weeklyStats(days, dateRef);
    title = `Czas pracy — tydzień ${stats.label}`;
  } else if (scope === 'month') {
    stats = monthlyStats(days, dateRef);
    title = `Czas pracy — miesiąc ${stats.label}`;
  } else if (scope === 'biweek') {
    stats = biweeklyStats(days, dateRef);
    title = `Czas pracy — 2 tygodnie ${stats.label}`;
  } else {
    if (!customFrom || !customTo) {
      throw new Error('Podaj zakres dat (od–do).');
    }
    stats = customPeriodStats(days, customFrom, customTo);
    title = `Czas pracy — okres ${stats.label}`;
  }

  if (stats.days.length === 0) {
    throw new Error('Brak dni do eksportu w wybranym okresie.');
  }

  const html = buildStatsHtml(stats, title, days);
  const { uri } = await Print.printToFileAsync({ html });
  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  let fileUri = uri;
  if (baseDir) {
    const dest = `${baseDir}czas-pracy-${scope}-${Date.now()}.pdf`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    fileUri = dest;
  }

  if (archive) {
    try {
      const archived = await saveWorkTimePdfToArchive({
        sourceUri: fileUri,
        title,
        scope,
        periodLabel: stats.label,
      });
      fileUri = archived.fileUri;
    } catch {
      // udostępnianie i tak działa z pliku tymczasowego
    }
  }

  if (share) {
    await sharePdf(fileUri, title);
  }

  return {
    title,
    periodLabel: stats.label,
    scope,
    fileUri,
  };
}
