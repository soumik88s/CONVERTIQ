import { GoogleGenAI, type SpeechConfig } from '@google/genai';
import { getServerConfig, type SupportedTtsLanguageCode, type VerifiedTtsVoice } from '../config/env.ts';
import { ensureBrowserPlayableAudio } from '../utils/audioFormat.ts';

export class TtsServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'TtsServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedApiKey = '';
let cachedTtsClient: GoogleGenAI | null = null;

function getTtsClient(apiKey: string): GoogleGenAI {
  if (!cachedTtsClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    // Dedicated v1beta client required for speechMetadata and speechConfig
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

function getUpstreamErrorDetails(err: unknown): { status?: number; message: string } {
  if (err && typeof err === 'object') {
    const obj = err as { status?: number; statusCode?: number; message?: string };
    return {
      status: typeof obj.status === 'number' ? obj.status : obj.statusCode,
      message: typeof obj.message === 'string' ? obj.message : 'Gemini TTS request failed.',
    };
  }
  return { message: 'Gemini TTS request failed.' };
}

export interface SynthesizeSpeechParams {
  text: string;
  voice: VerifiedTtsVoice['id'];
  language: SupportedTtsLanguageCode;
}

export interface SynthesizeSpeechOutput {
  audioBase64: string;
  mimeType: string;
  selectedLanguage: SupportedTtsLanguageCode;
  selectedVoice: VerifiedTtsVoice['id'];
  model: string;
  warnings: string[];
  processingTimeMs: number;
}

export async function synthesizeSpeechWithGemini(
  params: SynthesizeSpeechParams
): Promise<SynthesizeSpeechOutput> {
  const config = getServerConfig();
  if (!config.geminiApiKey) {
    throw new TtsServiceError(
      500,
      'API_KEY_MISSING',
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const client = getTtsClient(config.geminiApiKey);
  const startedAt = Date.now();
  const warnings: string[] = [];

  const speechConfig: SpeechConfig = {
    voiceConfig: {
      prebuiltVoiceConfig: {
        voiceName: params.voice,
      },
    },
    ...(params.language !== 'auto' ? { languageCode: params.language } : {}),
  };

  let response;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      response = await client.models.generateContent({
        model: config.ttsModel,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: params.text,
                speechMetadata: {
                  style: 'Clear, natural, articulate speech',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig,
        },
      });
      break;
    } catch (err) {
      const details = getUpstreamErrorDetails(err);
      const isTransient =
        details.status === 500 || details.status === 502 || details.status === 503;

      if (isTransient && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
        continue;
      }

      if (details.status === 400) {
        throw new TtsServiceError(
          400,
          'INVALID_TTS_ARGUMENT',
          `The speech request could not be processed for this language or text input (${details.message}).`
        );
      }
      if (details.status === 401) {
        throw new TtsServiceError(
          401,
          'UPSTREAM_UNAUTHORIZED',
          'Gemini API key is invalid or unauthorized. Verify GEMINI_API_KEY in Settings > Secrets.'
        );
      }
      if (details.status === 403) {
        throw new TtsServiceError(
          403,
          'UPSTREAM_FORBIDDEN',
          'Gemini API access was denied for the configured key or model. Verify permissions in Settings > Secrets.'
        );
      }
      if (details.status === 404) {
        throw new TtsServiceError(
          404,
          'MODEL_UNAVAILABLE',
          `Configured TTS model (${config.ttsModel}) was not found or is unavailable.`
        );
      }
      if (details.status === 429) {
        throw new TtsServiceError(
          429,
          'UPSTREAM_RATE_LIMIT',
          'Gemini API quota or rate limit exceeded. Please wait briefly and try again.'
        );
      }
      if (details.status === 500 || details.status === 502 || details.status === 503) {
        throw new TtsServiceError(
          500,
          'UPSTREAM_SERVER_ERROR',
          'Gemini TTS service encountered an internal error or temporary overload. Please retry shortly.'
        );
      }

      throw new TtsServiceError(
        500,
        'UPSTREAM_TTS_FAILURE',
        'Speech generation failed due to an upstream Gemini API error.'
      );
    }
  }

  const parts = response?.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((part) => Boolean(part.inlineData?.data));

  if (!audioPart?.inlineData?.data) {
    const finishReason = response?.candidates?.[0]?.finishReason;
    throw new TtsServiceError(
      424,
      'EMPTY_AUDIO_RESPONSE',
      finishReason
        ? `No audio was returned by the model (finish reason: ${finishReason}).`
        : 'No audio data was returned by the Gemini TTS model.'
    );
  }

  const rawBuffer = Buffer.from(audioPart.inlineData.data, 'base64');
  if (rawBuffer.length === 0) {
    throw new TtsServiceError(
      424,
      'EMPTY_AUDIO_BUFFER',
      'The Gemini TTS model returned an empty audio buffer.'
    );
  }

  const normalized = ensureBrowserPlayableAudio(rawBuffer, audioPart.inlineData.mimeType);
  if (normalized.convertedToWav) {
    warnings.push('Raw PCM audio stream was packaged with a WAV header for browser playback.');
  }

  return {
    audioBase64: normalized.buffer.toString('base64'),
    mimeType: normalized.mimeType,
    selectedLanguage: params.language,
    selectedVoice: params.voice,
    model: config.ttsModel,
    warnings,
    processingTimeMs: Date.now() - startedAt,
  };
}
