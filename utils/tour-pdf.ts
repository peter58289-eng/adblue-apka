import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import {
  formatDatePL,
  formatDateTimePL,
  formatTimePL,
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
    ? `<p class="doc-note"><strong>Notatka:</strong> ${escapeHtml(note!.trim())}</p>`
    : '';
  const photosHtml = hasPhotos
    ? await buildPhotosHtml(photos, options.imageWidth, options.includePhotos, onProgress)
    : '';

  return `<div class="doc-entry">
    <h3>${escapeHtml(title)}</h3>
    ${noteHtml}
    ${photosHtml}
  </div>`;
}

async function buildDocumentationSection(
  title: string,
  entries: Promise<string>[],
): Promise<string> {
  const blocks = (await Promise.all(entries)).filter(Boolean);
  if (!blocks.length) return '';
  return `<h2>${escapeHtml(title)}</h2>${blocks.join('')}`;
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
        <td style="text-align:right">${liters(l.liters)} L</td>
        <td>${l.note?.trim() ? escapeHtml(l.note.trim()) : '—'}</td>
        <td>${docFlag}</td>
      </tr>`;
    })
    .join('');

  const unloadingRows = unloadings
    .map((o, i) => {
      const diff = (o.actualLiters ?? 0) - (o.plannedLiters ?? 0);
      const docFlag = o.note?.trim() || o.photos?.length ? 'Tak' : '—';
      return `<tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(o.address)}</td>
        <td style="text-align:right">${liters(o.plannedLiters)}</td>
        <td style="text-align:right">${o.actualLiters > 0 ? liters(o.actualLiters) : '—'}</td>
        <td style="text-align:right">${o.actualLiters > 0 ? diff : '—'}</td>
        <td>${o.arrivedAt ? formatDateTimePL(o.arrivedAt) : '—'}</td>
        <td>${o.completedAt ? formatDateTimePL(o.completedAt) : '—'}</td>
        <td>${unloadingStatusLabel(o.status)}</td>
        <td>${o.note?.trim() ? escapeHtml(o.note.trim()) : '—'}</td>
        <td>${docFlag}</td>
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

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/>
<style>
  body { font-family: Arial, sans-serif; padding: 16px; color: #222; font-size: 12px; }
  h1 { color: #1a3a5c; font-size: 20px; }
  h2 { color: #1a3a5c; font-size: 15px; margin-top: 20px; }
  h3 { color: #1a3a5c; font-size: 13px; margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #ccc; padding: 6px; vertical-align: top; }
  th { background: #1a3a5c; color: #fff; }
  .summary { background: #f0f4f8; padding: 12px; border-radius: 6px; margin-top: 16px; }
  .summary strong { font-size: 16px; }
  .doc-entry {
    border: 1px solid #d8e2ec;
    border-radius: 6px;
    padding: 10px;
    margin-top: 10px;
  }
  .doc-note { margin: 0 0 10px; line-height: 1.45; }
  .photo-grid { display: block; margin-top: 8px; }
  .doc-photo {
    display: block;
    width: 100%;
    max-width: 100%;
    height: auto;
    margin-bottom: 14px;
    border: 1px solid #ccc;
    border-radius: 4px;
    object-fit: contain;
  }
  .photo-missing { color: #888; font-style: italic; margin: 4px 0; }
</style></head><body>
  <h1>Tura #${tour.tourNumber} · ${formatDatePL(tour.startedAt)}</h1>
  <p>Rozpoczęcie: ${formatDateTimePL(tour.startedAt)}</p>
  ${tour.completedAt ? `<p>Zakończenie: ${formatDateTimePL(tour.completedAt)}</p>` : ''}
  ${tour.carryOverLiters > 0 ? `<p>Reszta z poprzedniej tury: <strong>${liters(tour.carryOverLiters)} L</strong></p>` : ''}
  ${tour.tractorRegistration || tour.trailerRegistration ? `<p>Ciągnik: <strong>${escapeHtml(tour.tractorRegistration || '—')}</strong> · Naczepa: <strong>${escapeHtml(tour.trailerRegistration || '—')}</strong></p>` : ''}

  <h2>Załadunki</h2>
  <table>
    <tr><th>Nr załadunku</th><th>Data i godzina</th><th>Miejsce</th><th>Litry</th><th>Notatka</th><th>Zdjęcia</th></tr>
    ${loadingRows || '<tr><td colspan="6">Brak</td></tr>'}
  </table>
  ${loadingDocs}

  <h2>Rozładunki</h2>
  <table>
    <tr>
      <th>#</th><th>Adres</th><th>Plan [L]</th><th>Fakt [L]</th><th>Różn [L]</th>
      <th>Przyjazd</th><th>Zakończenie</th><th>Status</th><th>Notatka</th><th>Zdjęcia</th>
    </tr>
    ${unloadingRows || '<tr><td colspan="10">Brak</td></tr>'}
  </table>
  ${unloadingDocs}

  <div class="summary">
    <p>Ilość produktu w zbiorniku: <strong>${liters(totalAvailable)} L</strong></p>
    <p>Szacowana ilość do rozładunku: <strong>${liters(totalPlanned)} L</strong></p>
    <p>Rozładowano: <strong>${liters(totalUnloaded)} L</strong></p>
    <p>Pozostało AdBlue: <strong>${liters(remaining)} L</strong></p>
  </div>
  <p style="margin-top:24px;color:#888">Wygenerowano ${formatDatePL(new Date())} ${formatTimePL(new Date())}</p>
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
