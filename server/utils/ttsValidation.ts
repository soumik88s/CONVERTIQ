import {
  SUPPORTED_TTS_LANGUAGE_CODES,
  VERIFIED_TTS_VOICES,
  type SupportedTtsLanguageCode,
  type VerifiedTtsVoice,
} from '../config/env.ts';

export interface ValidatedTtsRequest {
  text: string;
  voice: VerifiedTtsVoice['id'];
  language: SupportedTtsLanguageCode;
}

export type TtsValidationResult =
  | { valid: true; data: ValidatedTtsRequest }
  | { valid: false; error: string };

const ALLOWED_VOICES = new Set<string>(VERIFIED_TTS_VOICES.map((v) => v.id));
const ALLOWED_LANGUAGES = new Set<string>(SUPPORTED_TTS_LANGUAGE_CODES);

export function validateServerTtsPayload(
  body: unknown,
  maxCharacters: number
): TtsValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;

  if (typeof record.text !== 'string') {
    return { valid: false, error: 'Field "text" is required and must be a string.' };
  }

  const trimmed = record.text.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Enter text to convert into speech.' };
  }

  if (record.text.length > maxCharacters) {
    return {
      valid: false,
      error: `Text length (${record.text.length}) exceeds the server limit of ${maxCharacters} characters.`,
    };
  }

  const requestedVoice = typeof record.voice === 'string' ? record.voice.trim() : 'Kore';
  if (!ALLOWED_VOICES.has(requestedVoice)) {
    return {
      valid: false,
      error: `Unsupported voice "${requestedVoice}". Verified voices: ${Array.from(ALLOWED_VOICES).join(', ')}.`,
    };
  }

  const requestedLanguage =
    typeof record.language === 'string' && record.language.trim() !== ''
      ? record.language.trim().toLowerCase()
      : 'auto';

  if (!ALLOWED_LANGUAGES.has(requestedLanguage)) {
    return {
      valid: false,
      error: `Unsupported language code "${requestedLanguage}". Supported codes: ${Array.from(ALLOWED_LANGUAGES).join(', ')}.`,
    };
  }

  return {
    valid: true,
    data: {
      text: record.text,
      voice: requestedVoice as VerifiedTtsVoice['id'],
      language: requestedLanguage as SupportedTtsLanguageCode,
    },
  };
}
