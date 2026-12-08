import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';

import { parseOrderFromOcrText } from './parse-order-from-text';
import { getGoogleMapsApiKeys } from './maps-config';

type ExtractTextFromImage = (uri: string) => Promise<string[]>;

/** expo-text-extractor wymaga custom/dev build — w Expo Go ładujemy opcjonalnie. */
function loadOnDeviceOcr(): {
  extractTextFromImage: ExtractTextFromImage | null;
  isSupported: boolean;
} {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-text-extractor') as {
      extractTextFromImage: ExtractTextFromImage;
      isSupported?: boolean;
    };
    return {
      extractTextFromImage: mod.extractTextFromImage,
      isSupported: Boolean(mod.isSupported),
    };
  } catch {
    return { extractTextFromImage: null, isSupported: false };
  }
}

// Lazy — nie ładuj natywnego OCR przy starcie aplikacji (unikamy crashy poza ekranem skanowania).
let extractTextFromImage: ExtractTextFromImage | null | undefined;
let isOnDeviceOcrSupported: boolean | undefined;

function getOnDeviceOcr() {
  if (extractTextFromImage === undefined) {
    const loaded = loadOnDeviceOcr();
    extractTextFromImage = loaded.extractTextFromImage;
    isOnDeviceOcrSupported = loaded.isSupported;
  }
  return {
    extractTextFromImage: extractTextFromImage ?? null,
    isSupported: Boolean(isOnDeviceOcrSupported),
  };
}

export type ExtractedOrder = {
  address: string;
  plannedLiters: number;
};

export type ExtractOrderResult = {
  order: ExtractedOrder | null;
  ocrText: string | null;
  error: string | null;
};

function getOcrSpaceApiKey(): string {
  const candidates = [
    process.env.EXPO_PUBLIC_OCR_SPACE_API_KEY,
    Constants.expoConfig?.extra?.ocrSpaceApiKey,
  ];
  for (const raw of candidates) {
    const key = (raw ?? '').trim();
    if (key && key !== 'helloworld') return key;
  }
  return '';
}

/** Lepsza jakość pod odczyt ekranu terminala (Stopp-Info). */
async function prepareImageForOcr(uri: string): Promise<string> {
  try {
    const manipulated = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 2000 } }],
      {
        compress: 0.92,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: false,
      },
    );
    return manipulated.uri;
  } catch {
    return uri;
  }
}

async function uriToBase64(uri: string): Promise<string | null> {
  try {
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return null;
  }
}

function scoreParsed(order: ExtractedOrder): number {
  let score = 0;
  if (order.plannedLiters > 0) score += 3;
  if (order.address.trim().length >= 5) score += 2;
  if (/\b(?:NL|DE|PL|BE|FR|AT|CH)\b/i.test(order.address)) score += 1;
  if (/entladung|shell|station|heemskerk|riiksweg|rijksweg/i.test(order.address)) score += 1;
  return score;
}

function considerResult(
  text: string,
  best: { order: ExtractedOrder | null; text: string | null; score: number },
): { order: ExtractedOrder | null; text: string | null; score: number; done: boolean } {
  const parsed = parseOrderFromOcrText(text);
  const score = scoreParsed(parsed);
  if (score > best.score) {
    best = { order: parsed, text, score };
  }
  const done = parsed.plannedLiters > 0 && parsed.address.trim().length >= 5;
  return { ...best, done };
}

/** OCR na telefonie — ML Kit (Android) / Vision (iOS). Nie wymaga internetu. */
async function recognizeOnDevice(uri: string): Promise<{ text: string | null; error: string | null }> {
  const ocr = getOnDeviceOcr();
  if (!ocr.isSupported || !ocr.extractTextFromImage) {
    return { text: null, error: 'OCR na urządzeniu niedostępny na tej platformie.' };
  }
  try {
    const lines = await ocr.extractTextFromImage(uri);
    const text = (lines ?? []).map((l) => String(l).trim()).filter(Boolean).join('\n');
    if (!text) {
      return { text: null, error: 'Na zdjęciu nie rozpoznano tekstu (OCR lokalny).' };
    }
    return { text, error: null };
  } catch (error) {
    return {
      text: null,
      error: error instanceof Error ? error.message : 'Błąd lokalnego OCR.',
    };
  }
}

/** Google Cloud Vision — używa kluczy Google z app.json (jeśli Vision API włączone). */
async function recognizeWithGoogleVision(
  base64: string,
): Promise<{ text: string | null; error: string | null }> {
  const keys = getGoogleMapsApiKeys();
  if (keys.length === 0) {
    return { text: null, error: 'Brak klucza Google Vision.' };
  }

  let lastError: string | null = null;
  for (const key of keys) {
    try {
      const response = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                image: { content: base64 },
                features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
                imageContext: { languageHints: ['de', 'en', 'nl', 'pl'] },
              },
            ],
          }),
        },
      );
      const json = (await response.json()) as {
        error?: { message?: string };
        responses?: Array<{
          fullTextAnnotation?: { text?: string };
          textAnnotations?: Array<{ description?: string }>;
          error?: { message?: string };
        }>;
      };
      if (!response.ok || json.error) {
        lastError = json.error?.message || `Vision HTTP ${response.status}`;
        continue;
      }
      const first = json.responses?.[0];
      if (first?.error?.message) {
        lastError = first.error.message;
        continue;
      }
      const text =
        first?.fullTextAnnotation?.text?.trim() ||
        first?.textAnnotations?.[0]?.description?.trim() ||
        null;
      if (text) return { text, error: null };
      lastError = 'Vision nie rozpoznał tekstu.';
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Brak połączenia Vision.';
    }
  }
  return { text: null, error: lastError };
}

async function recognizeWithOcrSpace(
  base64: string,
): Promise<{ text: string | null; error: string | null }> {
  const apiKey = getOcrSpaceApiKey();
  if (!apiKey) {
    return { text: null, error: 'Brak własnego klucza OCR.space.' };
  }

  const formData = new FormData();
  formData.append('base64Image', `data:image/jpeg;base64,${base64}`);
  formData.append('apikey', apiKey);
  formData.append('language', 'ger');
  formData.append('OCREngine', '2');
  formData.append('detectOrientation', 'true');
  formData.append('scale', 'true');
  formData.append('isTable', 'true');

  try {
    const response = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) return { text: null, error: `OCR.space HTTP ${response.status}` };
    const json = (await response.json()) as {
      IsErroredOnProcessing?: boolean;
      ErrorMessage?: string | string[];
      ParsedResults?: Array<{ ParsedText?: string }>;
    };
    if (json.IsErroredOnProcessing) {
      const msg = Array.isArray(json.ErrorMessage)
        ? json.ErrorMessage.join('; ')
        : json.ErrorMessage || 'Błąd OCR.space';
      return { text: null, error: String(msg) };
    }
    const text = json.ParsedResults?.[0]?.ParsedText?.trim() || null;
    return text
      ? { text, error: null }
      : { text: null, error: 'OCR.space nie rozpoznał tekstu.' };
  } catch (error) {
    return {
      text: null,
      error: error instanceof Error ? error.message : 'Brak połączenia OCR.space.',
    };
  }
}

/**
 * Odczyt zlecenia Stopp-Info ze zdjęcia.
 * 1) OCR lokalny (ML Kit) — działa offline
 * 2) Google Vision (jeśli klucz ma włączone Vision API)
 * 3) OCR.space (tylko z własnym kluczem)
 */
export async function extractOrderFromPhoto(uri: string): Promise<ExtractOrderResult> {
  const preparedUri = await prepareImageForOcr(uri);
  let best = { order: null as ExtractedOrder | null, text: null as string | null, score: -1 };
  const errors: string[] = [];

  const onDevice = await recognizeOnDevice(preparedUri);
  if (onDevice.text) {
    const next = considerResult(onDevice.text, best);
    best = { order: next.order, text: next.text, score: next.score };
    if (next.done) {
      return { order: best.order, ocrText: best.text, error: null };
    }
  } else if (onDevice.error) {
    errors.push(onDevice.error);
  }

  const base64 = await uriToBase64(preparedUri);
  if (base64) {
    const vision = await recognizeWithGoogleVision(base64);
    if (vision.text) {
      const next = considerResult(vision.text, best);
      best = { order: next.order, text: next.text, score: next.score };
      if (next.done) {
        return { order: best.order, ocrText: best.text, error: null };
      }
    } else if (vision.error) {
      errors.push(vision.error);
    }

    const space = await recognizeWithOcrSpace(base64);
    if (space.text) {
      const next = considerResult(space.text, best);
      best = { order: next.order, text: next.text, score: next.score };
      if (next.done) {
        return { order: best.order, ocrText: best.text, error: null };
      }
    } else if (space.error) {
      errors.push(space.error);
    }
  }

  if (best.order && (best.order.plannedLiters > 0 || best.order.address.trim().length >= 5)) {
    return { order: best.order, ocrText: best.text, error: null };
  }

  if (best.text) {
    return {
      order: best.order ?? { address: '', plannedLiters: 0 },
      ocrText: best.text,
      error: 'OCR odczytał tekst, ale nie znalazł adresu Entladung / litrów Verpackung.',
    };
  }

  return {
    order: null,
    ocrText: null,
    error:
      errors[0] ||
      'Nie udało się odczytać zlecenia ze zdjęcia. Zrób ostre zdjęcie całego Stopp-Info.',
  };
}

export function isExtractedOrderComplete(order: ExtractedOrder): boolean {
  return order.address.trim().length >= 5 && order.plannedLiters > 0;
}
