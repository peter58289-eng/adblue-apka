import { parseOrderFromOcrText } from './parse-order-from-text';

export type ExtractedOrder = {
  address: string;
  plannedLiters: number;
};

async function recognizeWithCloudOcr(uri: string, isTable = true): Promise<string | null> {
  const apiKey = process.env.EXPO_PUBLIC_OCR_SPACE_API_KEY || 'helloworld';

  const formData = new FormData();
  formData.append('file', {
    uri,
    type: 'image/jpeg',
    name: 'order.jpg',
  } as unknown as Blob);
  formData.append('apikey', apiKey);
  formData.append('language', 'ger');
  formData.append('OCREngine', '2');
  formData.append('detectOrientation', 'true');
  formData.append('scale', 'true');
  formData.append('isTable', isTable ? 'true' : 'false');
  formData.append('isCreateSearchablePdf', 'false');

  try {
    const response = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) return null;

    const json = (await response.json()) as {
      IsErroredOnProcessing?: boolean;
      ErrorMessage?: string | string[];
      ParsedResults?: Array<{ ParsedText?: string }>;
    };

    if (json.IsErroredOnProcessing) {
      console.warn('OCR error:', json.ErrorMessage);
      return null;
    }

    return json.ParsedResults?.[0]?.ParsedText?.trim() || null;
  } catch (error) {
    console.warn('OCR request failed:', error);
    return null;
  }
}

export async function extractOrderFromPhoto(uri: string): Promise<ExtractedOrder | null> {
  const textTable = await recognizeWithCloudOcr(uri, true);
  if (!textTable) return null;

  const parsedTable = parseOrderFromOcrText(textTable);
  if (!parsedTable.address && !parsedTable.plannedLiters) return null;
  if (parsedTable.plannedLiters > 0) return parsedTable;

  const textPlain = await recognizeWithCloudOcr(uri, false);
  if (textPlain) {
    const parsedPlain = parseOrderFromOcrText(textPlain);
    if (parsedPlain.plannedLiters > 0) {
      return {
        address: parsedTable.address || parsedPlain.address,
        plannedLiters: parsedPlain.plannedLiters,
      };
    }
  }

  return parsedTable;
}

export function isExtractedOrderComplete(order: ExtractedOrder): boolean {
  return order.address.trim().length >= 5 && order.plannedLiters > 0;
}
