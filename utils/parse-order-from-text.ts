import { ExtractedOrder } from './extract-order';

const SECTION_STOP =
  /^(versender|ladereferenz|lieferschein(?:nummer)?|bestellnummer|lieferung|pos\.?\s*\d|pos\b|inhalt|verpackung|frachtgewicht|stopp-info|status|auftrag|anfahrt|telemetrie|ref\.)/i;

/** Gęstość AdBlue 32,5% ≈ 1,09 kg/l — litry ≈ kg / 1,09 */
const ADBLUE_KG_PER_L = 1.09;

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

function isTypicalUnloadLiters(n: number): boolean {
  return n >= 500 && n <= 15000;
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
    .replace(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*[lL]\b/g, '$1 l')
    .replace(
      /(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s+[|Il1](?=\s+(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*kg)/gi,
      '$1 l ',
    )
    .replace(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s+[|Il1](?=\s*$)/gm, '$1 l')
    // „30001” / „3000l3270” — sklejone „l” jako cyfra 1
    .replace(/(\d{3,4})1(?=\s*(?:\d{3,5}\s*kg|kg))/gi, '$1 l ')
    .replace(/(\d{3,5})([lL])(?=\d)/g, '$1 $2 ')
    .replace(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*kg/gi, ' $1 kg ');
}

function collectKgValues(text: string): number[] {
  const kg: number[] = [];
  for (const match of text.matchAll(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,5})\s*kg/gi)) {
    const n = parseQuantityNumber(match[1]);
    if (isLikelyQuantity(n)) kg.push(n);
  }
  return kg;
}

function primaryFreightKg(kgValues: number[]): number | null {
  if (kgValues.length === 0) return null;
  // Frachtgewicht AdBlue zwykle 500–20000 kg
  const typical = kgValues.filter((n) => n >= 500 && n <= 20000);
  const pool = typical.length > 0 ? typical : kgValues;
  return Math.max(...pool);
}

/** Czy litry pasują do kg przy gęstości AdBlue (~1,09). */
function litersMatchKg(liters: number, kg: number): boolean {
  if (!isLikelyQuantity(liters) || !isLikelyQuantity(kg)) return false;
  const expected = kg / ADBLUE_KG_PER_L;
  const relErr = Math.abs(liters - expected) / expected;
  return relErr <= 0.08;
}

function expectedLitersFromKg(kg: number): number {
  return Math.round(kg / ADBLUE_KG_PER_L);
}

const QUANTITY_PATTERN = '(\\d{1,3}(?:[.\\s]\\d{3})+|\\d{2,5})';
const LITER_UNIT = '(?:\\s*l(?![a-zA-ZäöüÄÖÜ])|\\s+1(?!\\d)|\\s+I(?!\\d)|\\s+\\|)';

type LiterCandidate = {
  value: number;
  score: number;
  hasUnit: boolean;
};

function addCandidate(
  map: Map<number, LiterCandidate>,
  value: number,
  score: number,
  hasUnit: boolean,
  kgValues: number[],
) {
  if (!isLikelyQuantity(value)) return;
  if (kgValues.includes(value)) return;

  // OCR: „30001” z doklejonym l→1
  const variants = [value];
  if (value >= 10001 && value <= 99991 && value % 10 === 1) {
    variants.push(Math.floor(value / 10));
  }

  for (const v of variants) {
    if (!isLikelyQuantity(v) || kgValues.includes(v)) continue;
    let s = score;
    if (hasUnit) s += 30;
    if (isTypicalUnloadLiters(v)) s += 15;
    if (v % 50 === 0) s += 8;
    if (v % 100 === 0) s += 5;
    for (const kg of kgValues) {
      if (litersMatchKg(v, kg)) s += 55;
      else if (v < kg) s += 5;
    }
    const prev = map.get(v);
    if (!prev || s > prev.score) {
      map.set(v, { value: v, score: s, hasUnit: hasUnit || prev?.hasUnit === true });
    }
  }
}

function extractCandidatesFromLine(
  line: string,
  kgValues: number[],
  baseScore: number,
  map: Map<number, LiterCandidate>,
) {
  const normalized = normalizeOcrText(line);

  const withUnit = normalized.match(new RegExp(`${QUANTITY_PATTERN}${LITER_UNIT}`, 'i'));
  if (withUnit) {
    addCandidate(map, parseQuantityNumber(withUnit[1]), baseScore + 20, true, kgValues);
  }

  const ocrL = normalized.match(
    new RegExp(`${QUANTITY_PATTERN}(?:\\s+1(?!\\d)|\\s+I(?!\\d)|\\s+\\|)`, 'i'),
  );
  if (ocrL) {
    addCandidate(map, parseQuantityNumber(ocrL[1]), baseScore + 15, true, kgValues);
  }

  const withKg = normalized.match(
    new RegExp(`${QUANTITY_PATTERN}\\s*[lLI|1]?\\s+${QUANTITY_PATTERN}\\s*kg`, 'i'),
  );
  if (withKg) {
    const liters = parseQuantityNumber(withKg[1]);
    const kg = parseQuantityNumber(withKg[2]);
    if (kg > liters) {
      addCandidate(map, liters, baseScore + 40, true, kgValues);
    }
  }

  if (/adblue|verpack|32\s*[,.]?\s*5\s*%/i.test(normalized)) {
    const nums = [...normalized.matchAll(new RegExp(QUANTITY_PATTERN, 'g'))].map((m) =>
      parseQuantityNumber(m[1]),
    );
    for (const n of nums) {
      if (kgValues.includes(n)) continue;
      addCandidate(map, n, baseScore + 10, /adblue/i.test(normalized), kgValues);
    }
  }
}

/** Adres z sekcji „Entladung” (Stopp-Info). */
function extractEntladungAddress(lines: string[]): string {
  const startIdx = lines.findIndex((line) => /entlad/i.test(line));
  if (startIdx < 0) return '';

  const addressLines: string[] = [];
  const onSameLine = lines[startIdx].replace(/^.*?entlad\w*\b[:\s.-]*/i, '').trim();
  if (onSameLine && !SECTION_STOP.test(onSameLine) && !/^\d+$/.test(onSameLine)) {
    addressLines.push(onSameLine);
  }

  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (SECTION_STOP.test(line)) break;
    if (/status[-\s]?zeit/i.test(line)) break;
    if (/^\d{1,2}\.\d{1,2}\.\d{2,4}/.test(line)) break;
    if (/^\d+$/.test(line)) continue;
    if (/adblue/i.test(line)) break;
    if (new RegExp(`${QUANTITY_PATTERN}${LITER_UNIT}`, 'i').test(line)) break;
    addressLines.push(line);
    if (addressLines.length >= 6) break;
  }

  return addressLines.join('\n').trim();
}

/**
 * Litry z kolumny „Verpackung”.
 * Priorytet: sekcja Verpackung / para l+kg / zgodność z Frachtgewicht (gęstość AdBlue).
 * Nie bierzemy już „pierwszego lepszego” numeru z całego dokumentu.
 */
function extractVerpackungLiters(lines: string[], rawText: string): number {
  const text = normalizeOcrText(rawText);
  const kgValues = collectKgValues(text);
  const freightKg = primaryFreightKg(kgValues);
  const candidates = new Map<number, LiterCandidate>();

  const verpackungIdx = lines.findIndex((line) => /verpack/i.test(line));
  const inhaltIdx = lines.findIndex((line) => /^inhalt\b/i.test(line) || /\binhalt\b/i.test(line));
  const adblueIdx = lines.findIndex((line) => /adblue/i.test(line));
  const focusStart =
    verpackungIdx >= 0
      ? verpackungIdx
      : inhaltIdx >= 0
        ? inhaltIdx
        : adblueIdx >= 0
          ? Math.max(0, adblueIdx - 2)
          : -1;

  // 1) Najpierw okno wokół Verpackung / Inhalt / AdBlue
  if (focusStart >= 0) {
    const end = Math.min(lines.length, focusStart + 24);
    for (let i = focusStart; i < end; i++) {
      extractCandidatesFromLine(lines[i], kgValues, 50, candidates);
      if (i + 1 < end) {
        extractCandidatesFromLine(`${lines[i]} ${lines[i + 1]}`, kgValues, 48, candidates);
      }
      if (i + 2 < end) {
        extractCandidatesFromLine(
          `${lines[i]} ${lines[i + 1]} ${lines[i + 2]}`,
          kgValues,
          45,
          candidates,
        );
      }
    }
  }

  // 2) Pary „… l … kg” w całym tekście (silny sygnał)
  for (const match of text.matchAll(
    new RegExp(`${QUANTITY_PATTERN}\\s*[lLI|1]?\\s+${QUANTITY_PATTERN}\\s*kg`, 'gi'),
  )) {
    const liters = parseQuantityNumber(match[1]);
    const kg = parseQuantityNumber(match[2]);
    if (kg > liters) {
      addCandidate(candidates, liters, 70, true, kgValues);
    }
  }

  // 3) Linie tuż przed „… kg”
  for (let i = 0; i < lines.length; i++) {
    const kgMatch = lines[i].match(new RegExp(`${QUANTITY_PATTERN}\\s*kg`, 'i'));
    if (!kgMatch) continue;
    const kgVal = parseQuantityNumber(kgMatch[1]);
    if (i > 0) {
      extractCandidatesFromLine(lines[i - 1], kgValues, 35, candidates);
      extractCandidatesFromLine(`${lines[i - 1]} ${lines[i]}`, kgValues, 40, candidates);
    }
    if (i >= 2) {
      const maybe = parseQuantityNumber(lines[i - 2]);
      if (maybe && maybe < kgVal) addCandidate(candidates, maybe, 32, false, kgValues);
    }
    if (i >= 1) {
      const maybe = parseQuantityNumber(lines[i - 1].replace(/[lLI|]/g, '').trim());
      if (maybe && maybe < kgVal) addCandidate(candidates, maybe, 30, false, kgValues);
    }
  }

  // 4) Reszta dokumentu — niższy priorytet (żeby nie wygrywały nr zlecenia / Anfahrt)
  for (const line of lines) {
    extractCandidatesFromLine(line, kgValues, 5, candidates);
  }
  for (const match of text.matchAll(new RegExp(`${QUANTITY_PATTERN}${LITER_UNIT}`, 'gi'))) {
    addCandidate(candidates, parseQuantityNumber(match[1]), 12, true, kgValues);
  }

  // 5) Gdy jest Frachtgewicht — kandydat z gęstości AdBlue
  if (freightKg != null) {
    const expected = expectedLitersFromKg(freightKg);
    if (isTypicalUnloadLiters(expected)) {
      const compact = text.replace(/[.\s]/g, '');
      const appears = compact.includes(String(expected));
      addCandidate(candidates, expected, appears ? 60 : 25, false, kgValues);
    }
  }

  const ranked = [...candidates.values()].sort((a, b) => b.score - a.score || a.value - b.value);
  if (ranked.length > 0) {
    const best = ranked[0];
    // Gdy mamy kg i najlepszy wynik słabo pasuje, a expected z gęstości jest w kandydatach — bierz expected
    if (freightKg != null) {
      const expected = expectedLitersFromKg(freightKg);
      const expectedCand = candidates.get(expected);
      if (
        expectedCand &&
        !litersMatchKg(best.value, freightKg) &&
        litersMatchKg(expected, freightKg) &&
        expectedCand.score >= best.score - 20
      ) {
        return expected;
      }
    }
    return best.value;
  }

  // Ostateczny fallback: litry wyliczone z kg (AdBlue)
  if (freightKg != null) {
    const expected = expectedLitersFromKg(freightKg);
    if (isTypicalUnloadLiters(expected)) return expected;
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
