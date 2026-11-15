import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { Fueling } from '../types/fueling';
import { saveFuelingsPdfToArchive } from './fuelings-archive-storage';
import {
  calcConsumptionPer100km,
  computeFuelingStats,
  findPreviousFueling,
  formatDatePL,
  formatLPer100,
  monthRange,
  weekRange,
} from './fuelings-storage';

export type FuelingsPdfScope = 'day' | 'week' | 'month' | 'custom' | 'all';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');
}

function placeText(f: Fueling): string {
  const parts = [f.place.address, f.place.country].filter((x) => x && x.trim());
  return parts.length > 0 ? parts.join(', ') : '—';
}

function filterFuelings(
  fuelings: Fueling[],
  scope: FuelingsPdfScope,
  dateRef: string,
  customFrom?: string,
  customTo?: string,
): { list: Fueling[]; label: string; title: string } {
  let from = '';
  let to = '';
  let label = '';
  let title = '';

  if (scope === 'all') {
    const sorted = [...fuelings].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) {
      throw new Error('Brak tankowań do eksportu.');
    }
    from = sorted[0].date;
    to = sorted[sorted.length - 1].date;
    label = `${formatDatePL(from)} – ${formatDatePL(to)}`;
    title = `Tankowanie — wszystkie (${label})`;
    return { list: [...fuelings], label, title };
  }

  if (scope === 'day') {
    from = dateRef;
    to = dateRef;
    label = formatDatePL(dateRef);
    title = `Tankowanie — dzień ${label}`;
  } else if (scope === 'week') {
    const r = weekRange(dateRef);
    from = r.from;
    to = r.to;
    label = r.label;
    title = `Tankowanie — tydzień ${label}`;
  } else if (scope === 'month') {
    const r = monthRange(dateRef);
    from = r.from;
    to = r.to;
    label = r.label;
    title = `Tankowanie — miesiąc ${label}`;
  } else {
    if (!customFrom?.trim() || !customTo?.trim()) {
      throw new Error('Podaj zakres dat (od–do).');
    }
    from = customFrom.trim() <= customTo.trim() ? customFrom.trim() : customTo.trim();
    to = customFrom.trim() <= customTo.trim() ? customTo.trim() : customFrom.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      throw new Error('Podaj daty w formacie RRRR-MM-DD.');
    }
    label = `${formatDatePL(from)} – ${formatDatePL(to)}`;
    title = `Tankowanie — okres ${label}`;
  }

  const list = fuelings.filter((f) => f.date >= from && f.date <= to);
  if (list.length === 0) {
    throw new Error('Brak tankowań w wybranym okresie.');
  }
  return { list, label, title };
}

function buildFuelingsHtml(
  allFuelings: Fueling[],
  list: Fueling[],
  title: string,
  periodLabel: string,
): string {
  const stats = computeFuelingStats(list, undefined, undefined);
  const sorted = [...list].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.odometerKm ?? 0) - (b.odometerKm ?? 0) ||
      a.createdAt.localeCompare(b.createdAt),
  );

  const rows = sorted
    .map((f) => {
      const prev = findPreviousFueling(allFuelings, f);
      const cons = calcConsumptionPer100km(f.liters, f.odometerKm, prev?.odometerKm ?? null);
      return `
      <tr>
        <td>${escapeHtml(formatDatePL(f.date))}</td>
        <td>${escapeHtml(f.vehicleRegistration || '—')}</td>
        <td class="num">${f.odometerKm != null ? escapeHtml(f.odometerKm.toLocaleString('pl-PL')) : '—'}</td>
        <td class="num">${f.liters != null ? escapeHtml(`${f.liters.toLocaleString('pl-PL')} L`) : '—'}</td>
        <td class="num">${cons ? escapeHtml(formatLPer100(cons.lPer100)) : '—'}</td>
        <td class="num">${cons ? escapeHtml(`${cons.kmDriven.toLocaleString('pl-PL')} km`) : '—'}</td>
        <td>${escapeHtml(placeText(f))}</td>
        <td>${escapeHtml((f.note || '').trim() || '—')}</td>
      </tr>`;
    })
    .join('');

  const avg =
    stats.avgLPer100 != null
      ? stats.avgLPer100.toLocaleString('pl-PL', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        })
      : '—';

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
    .footer { margin-top: 12px; font-size: 8px; color: #94a3b8; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="sub">Okres: ${escapeHtml(periodLabel)} · MyAdBlue Asystent</div>
  <div class="cards">
    <div class="card"><div class="card-label">Tankowania</div><div class="card-value">${stats.count}</div></div>
    <div class="card"><div class="card-label">Suma litrów</div><div class="card-value">${
      stats.totalLiters > 0 ? escapeHtml(stats.totalLiters.toLocaleString('pl-PL')) : '—'
    }</div></div>
    <div class="card"><div class="card-label">Śr. L/100</div><div class="card-value">${escapeHtml(avg)}</div></div>
    <div class="card"><div class="card-label">Km (suma odc.)</div><div class="card-value">${
      stats.totalKm != null ? escapeHtml(`${stats.totalKm.toLocaleString('pl-PL')} km`) : '—'
    }</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Data</th>
        <th>Rejestracja</th>
        <th>Licznik</th>
        <th>Litry</th>
        <th>L/100</th>
        <th>Odcinek</th>
        <th>Stacja</th>
        <th>Notatka</th>
      </tr>
    </thead>
    <tbody>
      ${rows || '<tr><td colspan="8">Brak tankowań.</td></tr>'}
    </tbody>
  </table>
  <p class="footer">MyAdBlue Asystent — ewidencja tankowań (notatnik). L/100 liczone od poprzedniego tankowania tej samej rejestracji.</p>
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

export async function exportFuelingsPdf(
  fuelings: Fueling[],
  scope: FuelingsPdfScope,
  dateRef: string,
  customFrom?: string,
  customTo?: string,
  options?: { share?: boolean; archive?: boolean },
): Promise<{ title: string; periodLabel: string; scope: FuelingsPdfScope; fileUri: string }> {
  const share = options?.share !== false;
  const archive = options?.archive !== false;

  const { list, label, title } = filterFuelings(fuelings, scope, dateRef, customFrom, customTo);
  const html = buildFuelingsHtml(fuelings, list, title, label);
  const { uri } = await Print.printToFileAsync({ html });
  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  let fileUri = uri;
  if (baseDir) {
    const dest = `${baseDir}tankowanie-${scope}-${Date.now()}.pdf`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    fileUri = dest;
  }

  if (archive) {
    try {
      const archived = await saveFuelingsPdfToArchive({
        sourceUri: fileUri,
        title,
        scope,
        periodLabel: label,
      });
      fileUri = archived.fileUri;
    } catch {
      // udostępnianie i tak działa z pliku tymczasowego
    }
  }

  if (share) {
    await sharePdf(fileUri, title);
  }

  return { title, periodLabel: label, scope, fileUri };
}
