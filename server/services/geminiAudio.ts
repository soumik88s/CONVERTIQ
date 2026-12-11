
import { GoogleGenAI } from '@google/genai';
import {
  getServerConfig,
  type SupportedTtsLanguageCode,
} from '../config/env.ts';
import type { CanonicalAudioMimeType } from '../utils/audioValidation.ts';

export class VoiceServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'VoiceServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedApiKey = '';
let cachedAudioClient: GoogleGenAI | null = null;

function getAudioClient(apiKey: string): GoogleGenAI {
  if (!cachedAudioClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioClient;
}

function getUpstreamErrorDetails(err: unknown): {
  status?: number;
  message: string;
} {
  if (err && typeof err === 'object') {
    const obj = err as {
      status?: number;
      statusCode?: number;
      message?: string;
    };

    return {
      status: typeof obj.status === 'number' ? obj.status : obj.statusCode,
      message:
        typeof obj.message === 'string'
          ? obj.message
          : 'Gemini audio transcription failed.',
    };
  }

  return { message: 'Gemini audio transcription failed.' };
}

export interface TranscribeAudioParams {
  base64Data: string;
  mimeType: CanonicalAudioMimeType;
  languageHint: SupportedTtsLanguageCode;
}

export interface TranscribeAudioOutput {
  transcription: string;
  detectedLanguage: string | null;
  warnings: string[];
  model: string;
  processingTimeMs: number;
}

const LANGUAGE_LABELS: Record<SupportedTtsLanguageCode, string> = {
  auto: 'Auto-detect',
  en: 'English',
  hi: 'Hindi',
  bn: 'Bengali',
  ta: 'Tamil',
  te: 'Telugu',
  mr: 'Marathi',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  ja: 'Japanese',
  ar: 'Arabic',
};

function inferTranscriptLanguage(
  text: string,
  languageHint: SupportedTtsLanguageCode
): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (/[\u3040-\u30ff]/.test(trimmed)) return 'Japanese';
  if (/[\u0600-\u06ff]/.test(trimmed)) return 'Arabic';
  if (/[\u0980-\u09ff]/.test(trimmed)) return 'Bengali';
  if (/[\u0b80-\u0bff]/.test(trimmed)) return 'Tamil';
  if (/[\u0c00-\u0c7f]/.test(trimmed)) return 'Telugu';

  if (/[\u0900-\u097f]/.test(trimmed)) {
    return languageHint === 'mr' ? 'Marathi' : 'Hindi';
  }

  if (/[\u4e00-\u9fff]/.test(trimmed) && languageHint === 'ja') {
    return 'Japanese';
  }

  if (languageHint !== 'auto') {
    return LANGUAGE_LABELS[languageHint] ?? null;
  }

  const lower = ` ${trimmed.toLowerCase()} `;

  if (/[¿¡ñ]|(\b(el|la|los|las|una|esta|para|con|por|que|es|en)\b)/.test(lower)) {
    return 'Spanish';
  }

  if (/[œç]|(\b(le|la|les|des|une|est|dans|pour|avec|vous|nous)\b)/.test(lower)) {
    return 'French';
  }

  if (/[äöüß]|(\b(der|die|das|und|ist|ein|eine|mit|für|nicht)\b)/.test(lower)) {
    return 'German';
  }

  if (/\b(the|and|is|are|for|with|this|that|to|of|in|you)\b/.test(lower)) {
    return 'English';
  }

  return null;
}

function cleanTranscriptOutput(rawText: string): {
  transcription: string;
  isSilent: boolean;
} {
  const trimmed = rawText.trim();

  if (!trimmed) {
    return { transcription: '', isSilent: true };
  }

  const normalizedLower = trimmed.toLowerCase();

  if (
    /^\[?(?:no[_\s]+speech|silence|silent|inaudible|no[_\s]+spoken[_\s]+audio|music[_\s]+only)\]?\.?$/i.test(
      normalizedLower
    )
  ) {
    return { transcription: '', isSilent: true };
  }

  return { transcription: trimmed, isSilent: false };
}

export async function transcribeAudioWithGemini(
  params: TranscribeAudioParams
): Promise<TranscribeAudioOutput> {
  const config = getServerConfig();

  if (!config.geminiApiKey) {
    throw new VoiceServiceError(
      500,
      'API_KEY_MISSING',
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const client = getAudioClient(config.geminiApiKey);
  const startedAt = Date.now();

  // Multilingual transcription instructions
  const languageInstruction =
    params.languageHint === 'auto'
      ? [
          'Automatically identify the actual language spoken in the audio.',
          'Transcribe the speech verbatim in that same language.',
          'Use the correct native writing system and script.',
          'Do not translate the speech into English or any other language.',
        ].join(' ')
      : [
          `The selected spoken language is ${LANGUAGE_LABELS[params.languageHint]}.`,
          `Transcribe the audio in ${LANGUAGE_LABELS[params.languageHint]}.`,
          'Use the correct native writing system and script.',
          'Preserve the original spoken words without translating them.',
          'Do not automatically convert the transcription into English.',
          'If the audio is clearly spoken in another language, transcribe the actual language heard rather than inventing words.',
        ].join(' ');

  // Main Gemini transcription prompt
  const promptText = [
    'You are a professional multilingual speech transcription engine.',
    'Your task is speech transcription, not translation.',
    'Listen carefully to the audio and preserve the actual spoken language.',
    languageInstruction,
    'Do not provide an English translation, summary, explanation, or additional commentary.',
    'Use natural punctuation and the correct native writing system.',
    'Return only the transcribed speech.',
    'If the audio contains only silence or no recognizable spoken words, reply with exactly [NO_SPEECH] and nothing else.',
  ].join(' ');

  const audioPart = {
    inlineData: {
      mimeType: params.mimeType,
      data: params.base64Data,
    },
  };

  let response;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      response = await client.models.generateContent({
        model: config.transcribeModel,
        contents: {
          parts: [audioPart, { text: promptText }],
        },
      });

      break;
    } catch (err) {
      const details = getUpstreamErrorDetails(err);

      const isTransient =
        details.status === 500 ||
        details.status === 502 ||
        details.status === 503;

      if (isTransient && attempt < maxAttempts) {
        await new Promise((resolve) =>
          setTimeout(resolve, 400 * attempt)
        );
        continue;
      }

      console.error(
        '[CONVERTIQ Audio Upstream Error]',
        details.status,
        details.message
      );

      if (details.status === 400) {
        throw new VoiceServiceError(
          400,
          'INVALID_AUDIO_INPUT',
          `The audio could not be processed by Gemini (${details.message}).`
        );
      }

      if (details.status === 401) {
        throw new VoiceServiceError(
          401,
          'UPSTREAM_UNAUTHORIZED',
          'Gemini API key is invalid or unauthorized. Verify GEMINI_API_KEY in Settings > Secrets.'
        );
      }

      if (details.status === 403) {
        throw new VoiceServiceError(
          403,
          'UPSTREAM_FORBIDDEN',
          'Gemini API access was denied for the configured key or model. Verify permissions in Settings > Secrets.'
        );
      }

      if (details.status === 404) {
        throw new VoiceServiceError(
          404,
          'MODEL_UNAVAILABLE',
          `Configured transcription model (${config.transcribeModel}) was not found or is unavailable.`
        );
      }

      if (details.status === 429) {
        throw new VoiceServiceError(
          429,
          'UPSTREAM_RATE_LIMIT',
          'Gemini API quota or rate limit exceeded. Please wait briefly and try again.'
        );
      }

      if (
        details.status === 500 ||
        details.status === 502 ||
        details.status === 503
      ) {
        throw new VoiceServiceError(
          500,
          'UPSTREAM_SERVER_ERROR',
          'Gemini transcription service encountered an internal error or temporary overload. Please retry shortly.'
        );
      }

      const safeDetail = details.status
        ? `Upstream status ${details.status}: ${details.message}`
        : details.message;

      throw new VoiceServiceError(
        500,
        'UPSTREAM_TRANSCRIPTION_FAILURE',
        `Audio transcription failed due to an upstream Gemini API error (${safeDetail}).`
      );
    }
  }

  const rawText = response?.text ?? '';
  const finishReason = response?.candidates?.[0]?.finishReason;

  if (!rawText.trim() && finishReason && finishReason !== 'STOP') {
    throw new VoiceServiceError(
      424,
      'EMPTY_TRANSCRIPTION_RESPONSE',
      `No transcription output was returned (finish reason: ${finishReason}).`
    );
  }

  const { transcription, isSilent } =
    cleanTranscriptOutput(rawText);

  const detectedLanguage = isSilent
    ? null
    : inferTranscriptLanguage(transcription, params.languageHint);

  const warnings: string[] = [];

  if (isSilent || transcription === '') {
    warnings.push(
      'No spoken words were detected in this audio recording or file.'
    );
  }

  return {
    transcription,
    detectedLanguage,
    warnings,
    model: config.transcribeModel,
    processingTimeMs: Date.now() - startedAt,
  };
}
