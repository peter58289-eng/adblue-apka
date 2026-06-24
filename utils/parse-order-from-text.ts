import { ExtractedOrder } from './extract-order';

const SECTION_STOP =
  /^(versender|ladereferenz|lieferschein(?:nummer)?|bestellnummer|lieferung|pos\.?\s*\d|pos\b|inhalt|verpackung|frachtgewicht|stopp-info|status|auftrag|anfahrt|telemetrie|ref\.)/i;

/** Np. 3000, 3.000, 3 000, 1.234,56 */
function parseQuantityNumber(raw: string): number {
  const trimmed = raw.trim();
  const germanThousands = trimmed.match(/^(\d{1,3}(?:[.\s]\d{3})+)(?:,\d+)?$/);
  if (germanThousands) {
    return parseInt(germanThousands[1].replace(/[.\s]/g, ''), 10);
  }
  const cleaned = trimmed.replace(/\s/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function isLikelyQuantity(n: number): boolean {
  return n >= 200 && n <= 50000;
}

function normalizeLines(text: string): string[] {
  const lines = text
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const expanded: string[] = [];
  for (const line of lines) {
    expanded.push(line);
    if (line.includes('\t')) {
      expanded.push(...line.split('\t').map((part) => part.trim()).filter(Boolean));
    }
    if (/\s{2,}/.test(line) && !SECTION_STOP.test(line)) {
      expanded.push(...line.split(/\s{2,}/).map((part) => part.trim()).filter(Boolean));
    }
  }
  return expanded;
}

/** OCR często czyta „l” jako 1, I lub | — normalizujemy przed szukaniem litrów. */
function normalizeOcrText(text: string): string {
  return text
    .replace(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s+[|Il1](?=\s+(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*kg)/gi, '$1 l ')
    .replace(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s+[|Il1](?=\s*$)/gm, '$1 l')
    .replace(/(\d{3,5})([lL])(?=\d)/g, '$1 $2 ')
    .replace(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*kg/gi, ' $1 kg ');
}

function collectKgValues(text: string): Set<number> {
  const kg = new Set<number>();
  for (const match of text.matchAll(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*kg/gi)) {
    kg.add(parseQuantityNumber(match[1]));
  }
  return kg;
}

const QUANTITY_PATTERN = '(\\d{1,3}(?:[.\\s]\\d{3})+|\\d{2,5})';

function tryValue(value: number, kgValues: Set<number>): number | null {
  const rounded = Math.round(value);
  if (!isLikelyQuantity(rounded)) return null;
  if (kgValues.has(rounded)) return null;
  return rounded;
}

/** Adres z sekcji „Entladung” (Stopp-Info). */
function extractEntladungAddress(lines: string[]): string {
  const startIdx = lines.findIndex((line) => /^entladung\b/i.test(line));
  if (startIdx < 0) return '';

  const addressLines: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (SECTION_STOP.test(line)) break;
    if (/^\d{1,2}\.\d{1,2}\.\d{2,4}/.test(line)) break;
    if (/^\d+$/.test(line)) continue;
    if (/adblue/i.test(line)) break;
    if (new RegExp(`${QUANTITY_PATTERN}${LITER_UNIT}`, 'i').test(line)) break;
    addressLines.push(line);
    if (addressLines.length >= 5) break;
  }

  return addressLines.join('\n').trim();
}

const LITER_UNIT = '(?:\\s+l(?![a-zA-ZäöüÄÖÜ])|\\s+1(?!\\d)|\\s+I(?!\\d)|\\s+\\|)';

function extractLitersFromLine(line: string, kgValues: Set<number>): number | null {
  const normalized = normalizeOcrText(line);

  const withUnit = normalized.match(new RegExp(`${QUANTITY_PATTERN}${LITER_UNIT}`, 'i'));
  if (withUnit) {
    const liters = tryValue(parseQuantityNumber(withUnit[1]), kgValues);
    if (liters) return liters;
  }

  const ocrL = normalized.match(new RegExp(`${QUANTITY_PATTERN}(?:\\s+1(?!\\d)|\\s+I(?!\\d)|\\s+\\|)`, 'i'));
  if (ocrL) {
    const liters = tryValue(parseQuantityNumber(ocrL[1]), kgValues);
    if (liters) return liters;
  }

  const withKg = normalized.match(
    new RegExp(`${QUANTITY_PATTERN}\\s*[lLI|1]?\\s+${QUANTITY_PATTERN}\\s*kg`, 'i'),
  );
  if (withKg) {
    const liters = tryValue(parseQuantityNumber(withKg[1]), kgValues);
    const kg = parseQuantityNumber(withKg[2]);
    if (liters && kg > liters) return liters;
  }

  if (/adblue/i.test(normalized)) {
    const nums = [...normalized.matchAll(new RegExp(QUANTITY_PATTERN, 'g'))]
      .map((m) => parseQuantityNumber(m[1]))
      .filter((n) => isLikelyQuantity(n) && !kgValues.has(n));
    if (nums.length >= 2) {
      const sorted = [...nums].sort((a, b) => a - b);
      if (sorted[0] < sorted[1]) return sorted[0];
    }
    if (nums.length === 1) return nums[0];
  }

  return null;
}

/** Litry z kolumny „Verpackung” — tolerancja na błędy OCR (3000 l → 3000 1, 3.000 l). */
function extractVerpackungLiters(lines: string[], rawText: string): number {
  const text = normalizeOcrText(rawText);
  const kgValues = collectKgValues(text);

  for (const line of lines) {
    const liters = extractLitersFromLine(line, kgValues);
    if (liters) return liters;
  }

  for (let i = 0; i < lines.length; i++) {
    const kgMatch = lines[i].match(new RegExp(`${QUANTITY_PATTERN}\\s*kg`, 'i'));
    if (!kgMatch) continue;

    const kgVal = parseQuantityNumber(kgMatch[1]);
    if (i > 0) {
      const prevLiters = extractLitersFromLine(lines[i - 1], kgValues);
      if (prevLiters && prevLiters < kgVal) return prevLiters;
    }
  }

  const verpackungIdx = lines.findIndex((line) => /verpack/i.test(line));
  if (verpackungIdx >= 0) {
    for (let i = verpackungIdx; i < Math.min(verpackungIdx + 20, lines.length); i++) {
      const liters = extractLitersFromLine(lines[i], kgValues);
      if (liters) return liters;
    }
  }

  const adblueMatch = text.match(
    new RegExp(`adblue[\\s\\S]{0,160}?${QUANTITY_PATTERN}\\s*[lLI|1]?`, 'i'),
  );
  if (adblueMatch) {
    const liters = tryValue(parseQuantityNumber(adblueMatch[1]), kgValues);
    if (liters) return liters;
  }

  for (const match of text.matchAll(new RegExp(`${QUANTITY_PATTERN}${LITER_UNIT}`, 'gi'))) {
    const liters = tryValue(parseQuantityNumber(match[1]), kgValues);
    if (liters) return liters;
  }

  for (const match of text.matchAll(new RegExp(`${QUANTITY_PATTERN}(?:\\s+1(?!\\d)|\\s+I(?!\\d)|\\s+\\|)`, 'g'))) {
    const liters = tryValue(parseQuantityNumber(match[1]), kgValues);
    if (liters) return liters;
  }

  const allQuantities = lines
    .filter((line) => !/\b(?:NL|DE|PL|BE|FR|AT|CH)\s+\d{4,5}\b/i.test(line))
    .flatMap((line) => [...line.matchAll(new RegExp(QUANTITY_PATTERN, 'g'))])
    .map((m) => parseQuantityNumber(m[1]))
    .filter((n) => isLikelyQuantity(n) && !kgValues.has(n));

  if (allQuantities.length === 1) return allQuantities[0];
  if (allQuantities.length >= 2) {
    const sorted = [...new Set(allQuantities)].sort((a, b) => a - b);
    if (sorted[0] < sorted[1]) return sorted[0];
  }

  return 0;
}

function extractFallbackAddress(lines: string[]): string {
  const postalIdx = lines.findIndex((line) =>
    /\b(?:NL|DE|PL|BE|FR|AT|CH)\s+\d/.test(line),
  );
  if (postalIdx < 0) return '';

  const start = Math.max(0, postalIdx - 2);
  return lines
    .slice(start, postalIdx + 1)
    .filter((line) => !SECTION_STOP.test(line) && !/^\d+$/.test(line) && !/adblue/i.test(line))
    .join('\n')
    .trim();
}

export function parseOrderFromOcrText(text: string): ExtractedOrder {
  const lines = normalizeLines(text);
  const fullText = lines.join('\n');

  let address = extractEntladungAddress(lines);
  if (!address) {
    address = extractFallbackAddress(lines);
  }

  const plannedLiters = extractVerpackungLiters(lines, fullText);

  return { address, plannedLiters };
}
