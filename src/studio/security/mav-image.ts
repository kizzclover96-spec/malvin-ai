import { calculateAge, matchOwnerNames, type MavScreeningStatus } from './mav.ts';

export type PixelImage = { width: number; height: number; data: Uint8ClampedArray };
export type Bounds = { x: number; y: number; width: number; height: number };

function luminance(data: Uint8ClampedArray, index: number) { return 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2]; }

export function estimateDocumentImageQuality(image: PixelImage): { score: number; resolutionOk: boolean; sharpness: number; contrast: number } {
  if (image.width < 1 || image.height < 1 || image.data.length < image.width * image.height * 4) return { score: 0, resolutionOk: false, sharpness: 0, contrast: 0 };
  const resolutionOk = image.width >= 480 && image.height >= 300;
  const samples: number[] = [];
  let edgeTotal = 0;
  const stride = Math.max(1, Math.floor(Math.min(image.width, image.height) / 180));
  for (let y = stride; y < image.height; y += stride) for (let x = stride; x < image.width; x += stride) {
    const index = (y * image.width + x) * 4;
    const current = luminance(image.data, index);
    samples.push(current);
    edgeTotal += Math.abs(current - luminance(image.data, index - 4)) + Math.abs(current - luminance(image.data, index - image.width * 4));
  }
  const average = mean(samples);
  const contrast = Math.sqrt(mean(samples.map((value) => (value - average) ** 2))) / 128;
  const sharpness = Math.min(1, edgeTotal / Math.max(1, samples.length * 55));
  const resolutionScore = resolutionOk ? 1 : Math.min(1, Math.sqrt((image.width * image.height) / (480 * 300)));
  const score = Math.max(0, Math.min(1, resolutionScore * Math.min(1, contrast * 1.8) * Math.min(1, sharpness * 1.7)));
  return { score, resolutionOk, sharpness, contrast };
}

function mean(values: number[]) { return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0; }

export function detectDocumentBounds(image: PixelImage): Bounds | null {
  if (image.width < 8 || image.height < 8) return null;
  const cornerIndices = [0, (image.width - 1) * 4, ((image.height - 1) * image.width) * 4, (image.height * image.width - 1) * 4];
  const bg = [0, 1, 2].map((channel) => mean(cornerIndices.map((index) => image.data[index + channel])));
  const rowCounts = new Uint32Array(image.height);
  const colCounts = new Uint32Array(image.width);
  for (let y = 0; y < image.height; y += 1) for (let x = 0; x < image.width; x += 1) {
    const index = (y * image.width + x) * 4;
    const difference = Math.hypot(image.data[index] - bg[0], image.data[index + 1] - bg[1], image.data[index + 2] - bg[2]);
    if (difference > 48) { rowCounts[y] += 1; colCounts[x] += 1; }
  }
  const rows = [...rowCounts].map((count) => count / image.width);
  const cols = [...colCounts].map((count) => count / image.height);
  const yStart = rows.findIndex((ratio) => ratio > 0.5);
  const yEnd = rows.length - 1 - [...rows].reverse().findIndex((ratio) => ratio > 0.5);
  const xStart = cols.findIndex((ratio) => ratio > 0.5);
  const xEnd = cols.length - 1 - [...cols].reverse().findIndex((ratio) => ratio > 0.5);
  if (xStart < 0 || yStart < 0 || xEnd <= xStart || yEnd <= yStart) return null;
  if ((xEnd - xStart) * (yEnd - yStart) < image.width * image.height * 0.08) return null;
  return { x: xStart, y: yStart, width: xEnd - xStart + 1, height: yEnd - yStart + 1 };
}

export async function loadCanvasImage(source: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) { bitmap.close(); throw new Error('Canvas image processing is unavailable.'); }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

export async function matchLogoTemplate(sourceCanvas: HTMLCanvasElement, templateSource: string): Promise<{ score: number; x: number; y: number; width: number; height: number }> {
  const templateImage = new Image();
  templateImage.src = templateSource;
  await templateImage.decode();
  const templateCanvas = document.createElement('canvas');
  templateCanvas.width = templateImage.naturalWidth; templateCanvas.height = templateImage.naturalHeight;
  const templateContext = templateCanvas.getContext('2d', { willReadFrequently: true });
  const imageContext = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!templateContext || !imageContext) throw new Error('Template matching canvas is unavailable.');
  templateContext.drawImage(templateImage, 0, 0);
  const source = imageContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  const template = templateContext.getImageData(0, 0, templateCanvas.width, templateCanvas.height);
  const scales = [0.75, 1, 1.25, 1.5, 2];
  let best = { score: 0, x: 0, y: 0, width: 0, height: 0 };
  for (const scale of scales) {
    const width = Math.max(8, Math.round(templateCanvas.width * scale));
    const height = Math.max(8, Math.round(templateCanvas.height * scale));
    if (width > sourceCanvas.width || height > sourceCanvas.height) continue;
    const scaled = document.createElement('canvas'); scaled.width = width; scaled.height = height;
    const scaledContext = scaled.getContext('2d', { willReadFrequently: true });
    if (!scaledContext) continue;
    scaledContext.drawImage(templateCanvas, 0, 0, width, height);
    const target = scaledContext.getImageData(0, 0, width, height);
    const sampleStep = Math.max(1, Math.floor(Math.min(width, height) / 12));
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let y = 0; y <= sourceCanvas.height - height; y += Math.max(2, sampleStep)) for (let x = 0; x <= sourceCanvas.width - width; x += Math.max(2, sampleStep)) {
      let total = 0; let samples = 0;
      for (let ty = 0; ty < height; ty += sampleStep) for (let tx = 0; tx < width; tx += sampleStep) {
        const sourceAt = ((y + ty) * sourceCanvas.width + x + tx) * 4;
        const targetAt = (ty * width + tx) * 4;
        if (target.data[targetAt + 3] < 16) continue;
        total += Math.abs(luminance(source.data, sourceAt) - luminance(target.data, targetAt)); samples += 1;
      }
      const score = 1 - total / Math.max(1, samples * 255);
      if (score > best.score) best = { score, x, y, width, height };
      if (total < bestDistance) bestDistance = total;
    }
  }
  return best;
}

export function extractSyntheticDocumentFields(text: string): { legalName: string | null; dateOfBirth: string | null; expiryDate: string | null; layoutMatches: boolean } {
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const findField = (labels: string[]) => {
    for (const line of lines) for (const label of labels) {
      const match = line.match(new RegExp(`(?:${label})\\s*[:：-]?\\s*(.+)$`, 'i'));
      if (match?.[1]) return match[1].trim();
    }
    return null;
  };
  const legalName = findField(['LEGAL NAME', 'NAME'])?.replace(/[^\p{L}\p{M}\s,.'’\-]/gu, '').trim() ?? null;
  const parseDate = (value: string | null) => {
    if (!value) return null;
    const iso = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const dmy = value.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/);
    if (!dmy) return null;
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  };
  const birthRaw = findField(['DATE OF BIRTH', 'GEBURTSDATUM', 'DOB']);
  const expiryRaw = findField(['VALID UNTIL', 'EXPIRY DATE', 'GÜLTIG BIS']);
  const requiredLabels = ['DEMO COUNTRY', 'DEMO CARD', 'LEGAL NAME', 'DATE OF BIRTH', 'VALID UNTIL'];
  const normalized = text.normalize('NFKD').toLocaleUpperCase('und');
  return { legalName, dateOfBirth: parseDate(birthRaw), expiryDate: parseDate(expiryRaw), layoutMatches: requiredLabels.every((label) => normalized.includes(label)) };
}

export function evaluateRecognizedSyntheticDocument(input: { ocrText: string; ocrConfidence: number; logoScore: number; emblemScore: number; imageQuality: number; registeredLegalName: string; minimumAge: 16 | 18 | null; asOf?: Date }): { status: MavScreeningStatus | 'recognition_completed'; nameMatch: boolean | null; age: number | null; message: string; demoOnly: true } {
  const fields = extractSyntheticDocumentFields(input.ocrText);
  if (input.imageQuality < 0.28) return { status: 'insufficient_image_quality', nameMatch: null, age: null, message: 'Image quality is too low. Use a sharper, well-lit synthetic test image.', demoOnly: true };
  if (input.logoScore < 0.72 || input.emblemScore < 0.72 || !fields.layoutMatches) return { status: 'unsupported_document', nameMatch: null, age: null, message: 'The image did not match the synthetic demo logo, emblem and layout profile.', demoOnly: true };
  if (input.ocrConfidence < 55 || !fields.legalName || !fields.dateOfBirth || !fields.expiryDate) return { status: 'ocr_uncertainty', nameMatch: null, age: null, message: 'Required fields could not be read with enough confidence.', demoOnly: true };
  const nameCheck = matchOwnerNames(input.registeredLegalName, fields.legalName);
  if (!input.registeredLegalName.trim()) return { status: 'further_action_required', nameMatch: null, age: null, message: 'Add the registered legal owner name in Your profile before running this demo.', demoOnly: true };
  if (!nameCheck.matches) return { status: 'owner_name_mismatch', nameMatch: false, age: null, message: 'The OCR name does not match the registered name.', demoOnly: true };
  const age = calculateAge(fields.dateOfBirth, input.asOf);
  if (age === null) return { status: 'unable_to_verify', nameMatch: true, age: null, message: 'The extracted date is invalid or ambiguous.', demoOnly: true };
  const today = input.asOf ?? new Date();
  const expiryDate = fields.expiryDate ? new Date(`${fields.expiryDate}T00:00:00.000Z`) : null;
  const todayDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (!expiryDate || Number.isNaN(expiryDate.getTime()) || expiryDate < todayDate) return { status: 'document_inconsistency', nameMatch: true, age, message: 'The synthetic document validity date is expired or invalid.', demoOnly: true };
  if (input.minimumAge !== null && age < input.minimumAge) return { status: 'insufficient_age', nameMatch: true, age, message: `The recognized age does not meet the ${input.minimumAge}+ screening threshold.`, demoOnly: true };
  return { status: 'recognition_completed', nameMatch: true, age, message: input.minimumAge === null ? 'Synthetic document recognition completed. Basic mode has no MAV age requirement; production MSS clearance was not changed.' : `Preliminary synthetic screening passed ${input.minimumAge}+. Production MSS clearance was not changed.`, demoOnly: true };
}
