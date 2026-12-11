import {
  SUPPORTED_AUDIO_MIME_TYPES,
  SUPPORTED_TTS_LANGUAGE_CODES,
  type SupportedTtsLanguageCode,
} from '../config/env.ts';

export type CanonicalAudioMimeType =
  | 'audio/wav'
  | 'audio/mpeg'
  | 'audio/webm'
  | 'audio/ogg'
  | 'audio/mp4'
  | 'audio/aac';

export interface ValidatedAudioRequest {
  audioBuffer: Buffer;
  base64Data: string;
  mimeType: CanonicalAudioMimeType;
  fileName: string;
  languageHint: SupportedTtsLanguageCode;
}

export type AudioValidationResult =
  | { valid: true; data: ValidatedAudioRequest }
  | { valid: false; error: string; statusCode: number };

const ALLOWED_AUDIO_MIMES = new Set<string>(SUPPORTED_AUDIO_MIME_TYPES);
const ALLOWED_LANGUAGES = new Set<string>(SUPPORTED_TTS_LANGUAGE_CODES);

export function detectAudioMimeFromMagicBytes(buffer: Buffer): CanonicalAudioMimeType | null {
  if (buffer.length < 4) {
    return null;
  }

  // WAV: "RIFF" .... "WAVE"
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return 'audio/wav';
  }

  // OGG: "OggS"
  if (buffer.toString('ascii', 0, 4) === 'OggS') {
    return 'audio/ogg';
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'audio/webm';
  }

  // MP3 with ID3 tag
  if (buffer.toString('ascii', 0, 3) === 'ID3') {
    return 'audio/mpeg';
  }

  // MP4 / M4A: .... "ftyp"
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    return 'audio/mp4';
  }

  // AAC ADIF header
  if (buffer.toString('ascii', 0, 4) === 'ADIF') {
    return 'audio/aac';
  }

  // MPEG / ADTS frame sync (FF Fx)
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    const layer = (buffer[1] >> 1) & 0x03;
    if (layer === 0) {
      return 'audio/aac';
    }
    return 'audio/mpeg';
  }

  return null;
}

function canonicalizeAudioMime(rawMime: unknown): CanonicalAudioMimeType | null {
  if (typeof rawMime !== 'string') return null;
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.has(base)) return null;

  switch (base) {
    case 'audio/wav':
    case 'audio/wave':
    case 'audio/x-wav':
      return 'audio/wav';
    case 'audio/mp3':
    case 'audio/mpeg':
      return 'audio/mpeg';
    case 'audio/mp4':
    case 'audio/x-m4a':
      return 'audio/mp4';
    case 'audio/webm':
      return 'audio/webm';
    case 'audio/ogg':
      return 'audio/ogg';
    case 'audio/aac':
      return 'audio/aac';
    default:
      return null;
  }
}

export function validateServerAudioPayload(
  body: unknown,
  maxBytes: number
): AudioValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Request body must be a JSON object.',
    };
  }

  const record = body as Record<string, unknown>;

  if (typeof record.audioBase64 !== 'string' || record.audioBase64.trim() === '') {
    return {
      valid: false,
      statusCode: 400,
      error: 'Field "audioBase64" is required.',
    };
  }

  const cleanedBase64 = record.audioBase64
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleanedBase64) || cleanedBase64.length % 4 !== 0) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Invalid base64 audio payload.',
    };
  }

  const audioBuffer = Buffer.from(cleanedBase64, 'base64');
  if (audioBuffer.length === 0) {
    return {
      valid: false,
      statusCode: 400,
      error: 'The uploaded or recorded audio is empty (0 bytes).',
    };
  }

  if (audioBuffer.length > maxBytes) {
    return {
      valid: false,
      statusCode: 413,
      error: `Audio size (${(audioBuffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB server limit.`,
    };
  }

  const detectedMime = detectAudioMimeFromMagicBytes(audioBuffer);
  const claimedMime = canonicalizeAudioMime(record.mimeType);

  if (!detectedMime) {
    return {
      valid: false,
      statusCode: 400,
      error:
        'Unsupported or unrecognized audio binary format. Accepted formats: MP3, WAV, WebM, OGG, M4A, AAC.',
    };
  }

  if (record.mimeType && !claimedMime) {
    return {
      valid: false,
      statusCode: 400,
      error: `Unsupported audio MIME type (${String(record.mimeType)}). Accepted formats: MP3, WAV, WebM, OGG, M4A, AAC.`,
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

  const rawFileName = typeof record.fileName === 'string' ? record.fileName.trim() : 'audio';
  const safeFileName = rawFileName.slice(0, 180) || 'audio';

  return {
    valid: true,
    data: {
      audioBuffer,
      base64Data: cleanedBase64,
      mimeType: detectedMime,
      fileName: safeFileName,
      languageHint: languageHint as SupportedTtsLanguageCode,
    },
  };
}
