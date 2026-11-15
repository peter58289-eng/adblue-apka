import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import {
  formatDatePL,
  formatDateTimePL,
  Tour,
  TourAttachment,
  unloadingStatusLabel,
} from '../types/tour';
import {
  calcRemaining,
  calcTotalAvailable,
  calcTotalPlannedUnloadings,
  calcTotalUnloaded,
  getSortedUnloadings,
} from './tour-calc';
import { buildTourMapHtmlFromTour } from './tour-map-pdf';
import { ensureImageUri } from './tour-media';

const PDF_IMAGE_WIDTH_HIGH = 900;
const PDF_IMAGE_WIDTH_FALLBACK = 600;
const ANDROID_READ_URI_FLAG = 1;
const EXPORT_TIMEOUT_MS = 90_000;

export type PdfExportProgress = (message: string) => void;

type PdfBuildOptions = {
  imageWidth: number;
  includePhotos: boolean;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');
}

function liters(value: number | undefined | null): string {
  return (value ?? 0).toLocaleString('pl-PL');
}

function ensureFileUri(uri: string): string {
  if (uri.startsWith('file://')) return uri;
  if (uri.startsWith('/')) return `file://${uri}`;
  return uri;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

async function readImageAsDataUri(uri: string, maxWidth: number): Promise<string | null> {
  try {
    const fileUri = ensureImageUri(uri);
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) return null;

    const manipulated = await ImageManipulator.manipulateAsync(
      fileUri,
      [{ resize: { width: maxWidth } }],
      { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG, base64: true },
    );

    if (manipulated.base64) {
      return `data:image/jpeg;base64,${manipulated.base64}`;
    }

    return null;
  } catch {
    return null;
  }
}

async function buildPhotosHtml(
  photos: TourAttachment[] | undefined,
  imageWidth: number,
  includePhotos: boolean,
  onProgress?: PdfExportProgress,
): Promise<string> {
  const list = photos ?? [];
  if (!list.length) return '';

  if (!includePhotos) {
    return `<p class="photo-missing">Zdjęcia (${list.length}) — pominięte w tej wersji PDF ze względu na limit rozmiaru.</p>`;
  }

  const parts: string[] = [];
  for (let index = 0; index < list.length; index += 1) {
    onProgress?.(`Przetwarzam zdjęcie ${index + 1}/${list.length}…`);
    const photo = list[index];
    const src = await readImageAsDataUri(photo.uri, imageWidth);
    if (!src) {
      parts.push(`<p class="photo-missing">Zdjęcie ${index + 1}: nie udało się wczytać pliku</p>`);
      continue;
    }
    parts.push(`<img src="${src}" class="doc-photo" alt="Zdjęcie ${index + 1}"/>`);
  }

  return `<div class="photo-grid">${parts.join('')}</div>`;
}

async function buildDocEntry(
  title: string,
  note: string | undefined,
  photos: TourAttachment[] | undefined,
  options: PdfBuildOptions,
  onProgress?: PdfExportProgress,
): Promise<string> {
  const hasNote = Boolean(note?.trim());
  const hasPhotos = Boolean(photos?.length);
  if (!hasNote && !hasPhotos) return '';

  const noteHtml = hasNote
    ? `<div class="doc-note"><span class="doc-note-label">Notatka</span> ${escapeHtml(note!.trim())}</div>`
    : '';
  const photosHtml = hasPhotos
    ? await buildPhotosHtml(photos, options.imageWidth, options.includePhotos, onProgress)
    : '';

  return `<article class="doc-entry">
    <div class="doc-entry-title">${escapeHtml(title)}</div>
    ${noteHtml}
    ${photosHtml}
  </article>`;
}

async function buildDocumentationSection(
  title: string,
  entries: Promise<string>[],
): Promise<string> {
  const blocks = (await Promise.all(entries)).filter(Boolean);
  if (!blocks.length) return '';
  return `<section class="doc-section">
    <h2 class="section-title">${escapeHtml(title)}</h2>
    <div class="doc-list">${blocks.join('')}</div>
  </section>`;
}

async function buildTourHtml(
  tour: Tour,
  options: PdfBuildOptions,
  onProgress?: PdfExportProgress,
): Promise<string> {
  onProgress?.('Przygotowuję treść raportu…');

  const unloadings = getSortedUnloadings(tour);
  const totalAvailable = calcTotalAvailable(tour);
  const totalUnloaded = calcTotalUnloaded(tour.unloadings);
  const totalPlanned = calcTotalPlannedUnloadings(tour.unloadings);
  const remaining = calcRemaining(tour);

  const loadingRows = tour.loadings
    .map((l) => {
      const docFlag = l.note?.trim() || l.photos?.length ? 'Tak' : '—';
      return `<tr>
        <td>${escapeHtml(l.loadingNumber || '—')}</td>
        <td>${formatDateTimePL(l.dateTime)}</td>
        <td>${escapeHtml(l.location)}</td>
        <td class="num">${liters(l.liters)} L</td>
        <td>${l.note?.trim() ? escapeHtml(l.note.trim()) : '—'}</td>
        <td class="num">${docFlag}</td>
      </tr>`;
    })
    .join('');

  const unloadingRows = unloadings
    .map((o, i) => {
      const diff = (o.actualLiters ?? 0) - (o.plannedLiters ?? 0);
      const docFlag = o.note?.trim() || o.photos?.length ? 'Tak' : '—';
      return `<tr>
        <td class="num">${i + 1}</td>
        <td class="addr">${escapeHtml(o.address)}</td>
        <td class="num">${liters(o.plannedLiters)}</td>
        <td class="num">${o.actualLiters > 0 ? liters(o.actualLiters) : '—'}</td>
        <td class="num">${o.actualLiters > 0 ? diff : '—'}</td>
        <td>${o.arrivedAt ? formatDateTimePL(o.arrivedAt) : '—'}</td>
        <td>${o.completedAt ? formatDateTimePL(o.completedAt) : '—'}</td>
        <td>${unloadingStatusLabel(o.status)}</td>
        <td>${o.note?.trim() ? escapeHtml(o.note.trim()) : '—'}</td>
        <td class="num">${docFlag}</td>
      </tr>`;
    })
    .join('');

  const loadingDocs = await buildDocumentationSection(
    'Dokumentacja — załadunki',
    tour.loadings.map((l) =>
      buildDocEntry(
        `Załadunek ${l.loadingNumber || '—'} · ${l.location} · ${formatDateTimePL(l.dateTime)}`,
        l.note,
        l.photos,
        options,
        onProgress,
      ),
    ),
  );

  const unloadingDocs = await buildDocumentationSection(
    'Dokumentacja — rozładunki',
    unloadings.map((o, i) =>
      buildDocEntry(
        `Rozładunek #${i + 1} · ${o.address.split('\n')[0] ?? o.address}`,
        o.note,
        o.photos,
        options,
        onProgress,
      ),
    ),
  );

  const mapHtml =
    unloadings.length > 0 || (tour.loadings?.length ?? 0) > 0
      ? await buildTourMapHtmlFromTour(tour, onProgress)
      : '';

  const metaItems = [
    `<div class="meta-item"><span class="meta-label">Rozpoczęcie</span><span class="meta-value">${formatDateTimePL(tour.startedAt)}</span></div>`,
    tour.completedAt
      ? `<div class="meta-item"><span class="meta-label">Zakończenie</span><span class="meta-value">${formatDateTimePL(tour.completedAt)}</span></div>`
      : '',
    tour.carryOverLiters > 0
      ? `<div class="meta-item"><span class="meta-label">Reszta z poprzedniej tury</span><span class="meta-value">${liters(tour.carryOverLiters)} L</span></div>`
      : '',
    tour.tractorRegistration || tour.trailerRegistration
      ? `<div class="meta-item meta-item-wide"><span class="meta-label">Pojazd</span><span class="meta-value">Ciągnik: ${escapeHtml(tour.tractorRegistration || '—')} · Naczepa: ${escapeHtml(tour.trailerRegistration || '—')}</span></div>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    margin: 0;
    padding: 20px 22px 28px;
    color: #1e293b;
    font-size: 11px;
    line-height: 1.45;
    background: #fff;
  }
  .report-header {
    background: linear-gradient(135deg, #1a3a5c 0%, #2d5a87 100%);
    color: #fff;
    border-radius: 10px;
    padding: 16px 18px;
    margin-bottom: 16px;
  }
  .report-header h1 {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .report-subtitle {
    margin-top: 4px;
    font-size: 12px;
    opacity: 0.9;
  }
  .meta-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }
  .meta-item {
    background: rgba(255,255,255,0.12);
    border-radius: 8px;
    padding: 8px 10px;
    min-width: 140px;
    flex: 1;
  }
  .meta-item-wide { flex: 2 1 100%; }
  .meta-label {
    display: block;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    opacity: 0.8;
    margin-bottom: 2px;
  }
  .meta-value { font-size: 11px; font-weight: 600; }
  .summary-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 18px;
  }
  .summary-card {
    flex: 1 1 calc(50% - 8px);
    min-width: 140px;
    background: #f0f4f8;
    border: 1px solid #d8e2ec;
    border-radius: 8px;
    padding: 10px 12px;
  }
  .summary-card-label {
    display: block;
    font-size: 9px;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    margin-bottom: 4px;
  }
  .summary-card-value {
    font-size: 16px;
    font-weight: 700;
    color: #1a3a5c;
  }
  .section-title {
    font-size: 14px;
    font-weight: 700;
    color: #1a3a5c;
    margin: 22px 0 10px;
    padding-bottom: 5px;
    border-bottom: 2px solid #1a3a5c;
  }
  .section-title:first-of-type { margin-top: 0; }
  .data-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
    font-size: 10px;
  }
  .data-table th,
  .data-table td {
    border: 1px solid #cbd5e1;
    padding: 7px 8px;
    vertical-align: top;
    text-align: left;
  }
  .data-table th {
    background: #1a3a5c;
    color: #fff;
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .data-table tbody tr:nth-child(even) td { background: #f8fafc; }
  .data-table .num { text-align: right; white-space: nowrap; }
  .data-table .addr { min-width: 120px; line-height: 1.35; }
  .map-section { margin-top: 6px; }
  .map-section .section-title { margin-top: 18px; }
  .route-map,
  .route-map-osm,
  .route-map-google {
    display: block;
    width: 100%;
    max-width: 100%;
    margin: 0 auto;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    overflow: hidden;
    box-shadow: 0 1px 4px rgba(15,23,42,0.08);
  }
  .map-legend {
    margin: 8px 0 0;
    padding-left: 18px;
    font-size: 10px;
    color: #334155;
    line-height: 1.45;
  }
  .map-legend li { margin-bottom: 2px; }
  .map-attribution {
    font-size: 8px;
    color: #94a3b8;
    text-align: right;
    margin: 4px 0 0;
  }
  .map-missing {
    color: #64748b;
    font-style: italic;
    margin: 6px 0;
    padding: 12px;
    background: #f8fafc;
    border-radius: 6px;
  }
  .doc-section { margin-top: 20px; page-break-inside: avoid; }
  .doc-section .section-title { margin-top: 0; }
  .doc-list { display: block; }
  .doc-entry {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 4px solid #2d5a87;
    border-radius: 8px;
    padding: 10px 12px;
    margin-top: 8px;
    page-break-inside: avoid;
  }
  .doc-entry-title {
    font-size: 12px;
    font-weight: 700;
    color: #1a3a5c;
    margin: 0 0 6px;
    line-height: 1.35;
  }
  .doc-note {
    margin: 0;
    padding: 8px 10px;
    background: #fff;
    border-radius: 6px;
    border: 1px solid #e2e8f0;
    line-height: 1.45;
    font-size: 11px;
  }
  .doc-note-label {
    display: inline-block;
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    color: #64748b;
    margin-right: 6px;
  }
  .photo-grid { display: block; margin-top: 8px; }
  .doc-photo {
    display: block;
    width: 100%;
    max-width: 100%;
    max-height: 320px;
    height: auto;
    margin-top: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    object-fit: contain;
  }
  .photo-missing {
    color: #64748b;
    font-style: italic;
    margin: 6px 0 0;
    font-size: 10px;
  }
  .report-footer {
    margin-top: 24px;
    padding-top: 10px;
    border-top: 1px solid #e2e8f0;
    font-size: 9px;
    color: #94a3b8;
    text-align: center;
  }
</style></head><body>
  <header class="report-header">
    <h1>Tura #${tour.tourNumber}</h1>
    <div class="report-subtitle">Raport AdBlue · ${formatDatePL(tour.startedAt)}</div>
    ${metaItems ? `<div class="meta-grid">${metaItems}</div>` : ''}
  </header>

  <div class="summary-grid">
    <div class="summary-card">
      <span class="summary-card-label">Po załadowaniu</span>
      <span class="summary-card-value">${liters(totalAvailable)} L</span>
    </div>
    <div class="summary-card">
      <span class="summary-card-label">Zaplanowane litry</span>
      <span class="summary-card-value">${liters(totalPlanned)} L</span>
    </div>
    <div class="summary-card">
      <span class="summary-card-label">Rozładowano</span>
      <span class="summary-card-value">${liters(totalUnloaded)} L</span>
    </div>
    <div class="summary-card">
      <span class="summary-card-label">Pozostało AdBlue</span>
      <span class="summary-card-value">${liters(remaining)} L</span>
    </div>
  </div>

  <h2 class="section-title">Załadunki</h2>
  <table class="data-table">
    <thead>
      <tr><th>Nr</th><th>Data i godzina</th><th>Miejsce</th><th>Litry</th><th>Notatka</th><th>Zdj.</th></tr>
    </thead>
    <tbody>
      ${loadingRows || '<tr><td colspan="6">Brak załadunków</td></tr>'}
    </tbody>
  </table>
  ${loadingDocs}

  <h2 class="section-title">Rozładunki</h2>
  <table class="data-table">
    <thead>
      <tr>
        <th>#</th><th>Adres</th><th>Plan</th><th>Fakt</th><th>Różn.</th>
        <th>Przyjazd</th><th>Koniec</th><th>Status</th><th>Notatka</th><th>Zdj.</th>
      </tr>
    </thead>
    <tbody>
      ${unloadingRows || '<tr><td colspan="10">Brak rozładunków</td></tr>'}
    </tbody>
  </table>

  ${mapHtml ? `<div class="map-section">${mapHtml}</div>` : ''}
  ${unloadingDocs}

  <footer class="report-footer">Wygenerowano ${formatDateTimePL(new Date().toISOString())} · AdBlue Apka</footer>
</body></html>`;
}

async function savePdfCopy(tour: Tour, sourceUri: string): Promise<string> {
  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!baseDir) {
    return ensureFileUri(sourceUri);
  }

  const fileName = `tura-${tour.tourNumber}-${tour.startedAt.slice(0, 10)}.pdf`;
  const dest = `${baseDir}${fileName}`;
  await FileSystem.deleteAsync(dest, { idempotent: true });
  await FileSystem.copyAsync({ from: sourceUri, to: dest });

  const info = await FileSystem.getInfoAsync(dest);
  if (!info.exists) {
    throw new Error('Nie udało się zapisać kopii pliku PDF.');
  }

  return ensureFileUri(dest);
}

async function renderPdfFile(
  tour: Tour,
  options: PdfBuildOptions,
  onProgress?: PdfExportProgress,
): Promise<string> {
  onProgress?.('Tworzę plik PDF…');
  const html = await buildTourHtml(tour, options, onProgress);
  const { uri } = await Print.printToFileAsync({ html });
  return savePdfCopy(tour, uri);
}

async function sharePdfAndroid(fileUri: string, tourNumber: number): Promise<void> {
  const localUri = ensureFileUri(fileUri);
  const title = `Tura #${tourNumber}`;

  if (await Sharing.isAvailableAsync()) {
    try {
      await Sharing.shareAsync(localUri, {
        mimeType: 'application/pdf',
        dialogTitle: title,
      });
      return;
    } catch (error) {
      console.warn('expo-sharing failed', error);
    }
  }

  try {
    const result = await Share.share({
      title,
      message: `Raport ${title}`,
      url: localUri,
    });
    if (result.action !== Share.dismissedAction) {
      return;
    }
  } catch (error) {
    console.warn('Share.share failed', error);
  }

  const contentUri = await FileSystem.getContentUriAsync(localUri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: 'application/pdf',
    flags: ANDROID_READ_URI_FLAG,
  });
}

async function sharePdfFile(tour: Tour, fileUri: string): Promise<void> {
  const localUri = ensureFileUri(fileUri);

  if (Platform.OS === 'android') {
    await sharePdfAndroid(localUri, tour.tourNumber);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Udostępnianie plików nie jest dostępne na tym urządzeniu.');
  }

  await Sharing.shareAsync(localUri, {
    mimeType: 'application/pdf',
    dialogTitle: `PDF — Tura #${tour.tourNumber}`,
    UTI: 'com.adobe.pdf',
  });
}

async function openPdfPrintDialog(fileUri: string): Promise<void> {
  await Print.printAsync({ uri: ensureFileUri(fileUri) });
}

export async function exportTourPdf(
  tour: Tour,
  onProgress?: PdfExportProgress,
): Promise<'shared' | 'printed'> {
  const attempts: PdfBuildOptions[] = [
    { imageWidth: PDF_IMAGE_WIDTH_HIGH, includePhotos: true },
    { imageWidth: PDF_IMAGE_WIDTH_FALLBACK, includePhotos: true },
    { imageWidth: PDF_IMAGE_WIDTH_FALLBACK, includePhotos: false },
  ];

  let pdfUri: string | null = null;
  let usedLightVersion = false;
  let lastError: unknown;

  for (const [index, options] of attempts.entries()) {
    try {
      pdfUri = await withTimeout(
        renderPdfFile(tour, options, onProgress),
        EXPORT_TIMEOUT_MS,
        'Przekroczono czas generowania PDF. Spróbuj ponownie.',
      );
      usedLightVersion = index > 0;
      break;
    } catch (error) {
      lastError = error;
      console.warn('PDF render attempt failed', options, error);
      onProgress?.('Ponawiam z prostszą wersją…');
    }
  }

  if (!pdfUri) {
    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`Nie udało się utworzyć pliku PDF: ${detail}`);
  }

  onProgress?.('Otwieram udostępnianie…');

  let shareError: unknown;
  try {
    await sharePdfFile(tour, pdfUri);
    return 'shared';
  } catch (error) {
    shareError = error;
    console.warn('PDF share failed, opening print dialog', error);
  }

  onProgress?.('Otwieram podgląd PDF…');
  try {
    await openPdfPrintDialog(pdfUri);
    return 'printed';
  } catch (printError) {
    const shareDetail = shareError instanceof Error ? shareError.message : String(shareError);
    const printDetail = printError instanceof Error ? printError.message : String(printError);
    throw new Error(
      usedLightVersion
        ? `PDF utworzono w uproszczonej wersji, ale nie udało się go otworzyć (${printDetail}).`
        : `PDF utworzono, ale udostępnianie i podgląd się nie powiodły (${shareDetail}).`,
    );
  }
}
