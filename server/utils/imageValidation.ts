import {
  SUPPORTED_IMAGE_MIME_TYPES,
  SUPPORTED_TTS_LANGUAGE_CODES,
  type SupportedImageMimeType,
  type SupportedTtsLanguageCode,
} from '../config/env.ts';

export interface ValidatedImageRequest {
  imageBuffer: Buffer;
  base64Data: string;
  mimeType: SupportedImageMimeType;
  fileName: string;
  languageHint: SupportedTtsLanguageCode;
}

export type ImageValidationResult =
  | { valid: true; data: ValidatedImageRequest }
  | { valid: false; error: string; statusCode: number };

const ALLOWED_IMAGE_MIMES = new Set<string>(SUPPORTED_IMAGE_MIME_TYPES);
const ALLOWED_LANGUAGES = new Set<string>(SUPPORTED_TTS_LANGUAGE_CODES);

export function detectImageMimeFromMagicBytes(buffer: Buffer): SupportedImageMimeType | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

function normalizeClaimedMime(mime: unknown): string {
  if (typeof mime !== 'string') return '';
  const base = mime.split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return base;
}

export function validateServerImagePayload(
  body: unknown,
  maxBytes: number
): ImageValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Request body must be a JSON object.',
    };
  }

  const record = body as Record<string, unknown>;

  if (typeof record.imageBase64 !== 'string' || record.imageBase64.trim() === '') {
    return {
      valid: false,
      statusCode: 400,
      error: 'Field "imageBase64" is required.',
    };
  }

  const cleanedBase64 = record.imageBase64
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleanedBase64) || cleanedBase64.length % 4 !== 0) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Invalid base64 image payload.',
    };
  }

  const imageBuffer = Buffer.from(cleanedBase64, 'base64');
  if (imageBuffer.length === 0) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Uploaded image is empty (0 bytes).',
    };
  }

  if (imageBuffer.length > maxBytes) {
    return {
      valid: false,
      statusCode: 413,
      error: `Image size (${(imageBuffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB server limit.`,
    };
  }

  const detectedMime = detectImageMimeFromMagicBytes(imageBuffer);
  if (!detectedMime) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Unsupported or corrupted image file. Only valid JPG, JPEG, PNG, and WebP images are accepted.',
    };
  }

  const claimedMime = normalizeClaimedMime(record.mimeType);
  if (claimedMime && !ALLOWED_IMAGE_MIMES.has(claimedMime)) {
    return {
      valid: false,
      statusCode: 400,
      error: `Unsupported image MIME type (${claimedMime}). Accepted types: image/jpeg, image/png, image/webp.`,
    };
  }

  const languageHint =
    typeof record.languageHint === 'string' && record.languageHint.trim() !== ''
      ? record.languageHint.trim().toLowerCase()
      : 'auto';

  if (!ALLOWED_LANGUAGES.has(languageHint)) {
    return {
      valid: false,
      statusCode: 400,
      error: `Unsupported language hint "${languageHint}".`,
    };
  }

  const rawFileName = typeof record.fileName === 'string' ? record.fileName.trim() : 'image';
  const safeFileName = rawFileName.slice(0, 180) || 'image';

  return {
    valid: true,
    data: {
      imageBuffer,
      base64Data: cleanedBase64,
      mimeType: detectedMime,
      fileName: safeFileName,
      languageHint: languageHint as SupportedTtsLanguageCode,
    },
  };
}
