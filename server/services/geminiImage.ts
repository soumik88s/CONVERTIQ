import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  getServerConfig,
  type SupportedImageMimeType,
  type SupportedTtsLanguageCode,
} from '../config/env.ts';

export class ImageServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ImageServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedApiKey = '';
let cachedVisionClient: GoogleGenAI | null = null;

function getVisionClient(apiKey: string): GoogleGenAI {
  if (!cachedVisionClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedVisionClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedVisionClient;
}

function getUpstreamErrorDetails(err: unknown): { status?: number; message: string } {
  if (err && typeof err === 'object') {
    const obj = err as { status?: number; statusCode?: number; message?: string };
    return {
      status: typeof obj.status === 'number' ? obj.status : obj.statusCode,
      message: typeof obj.message === 'string' ? obj.message : 'Gemini image analysis failed.',
    };
  }
  return { message: 'Gemini image analysis failed.' };
}

export interface AnalyzeImageParams {
  base64Data: string;
  mimeType: SupportedImageMimeType;
  languageHint: SupportedTtsLanguageCode;
}

export interface AnalyzeImageOutput {
  success: true;
  extractedText: string;
  imageDescription: string;
  detectedLanguage: string | null;
  warnings: string[];
  model: string;
  processingTimeMs: number;
}

interface RawGeminiVisionPayload {
  extractedText?: unknown;
  imageDescription?: unknown;
  detectedLanguage?: unknown;
  textLegibility?: unknown;
  warnings?: unknown;
}

function parseGeminiVisionText(rawText: string): {
  payload: RawGeminiVisionPayload;
  fallbackWarning?: string;
} {
  const trimmed = rawText.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(withoutFences);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { payload: parsed as RawGeminiVisionPayload };
    }
    if (typeof parsed === 'string') {
      return {
        payload: {
          extractedText: parsed,
          imageDescription: '',
          detectedLanguage: null,
          warnings: [],
        },
        fallbackWarning: 'Structured metadata was omitted by the model; showing extracted text.',
      };
    }
  } catch {
    // Fall back gracefully if model returned plain text despite responseMimeType
  }

  return {
    payload: {
      extractedText: withoutFences,
      imageDescription: '',
      detectedLanguage: null,
      warnings: [],
    },
    fallbackWarning:
      'Gemini returned plain text instead of structured JSON; showing raw extracted output.',
  };
}

export async function analyzeImageWithGemini(
  params: AnalyzeImageParams
): Promise<AnalyzeImageOutput> {
  const config = getServerConfig();
  if (!config.geminiApiKey) {
    throw new ImageServiceError(
      500,
      'API_KEY_MISSING',
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const client = getVisionClient(config.geminiApiKey);
  const startedAt = Date.now();

  const languageContext =
    params.languageHint === 'auto'
      ? 'Automatically detect the language(s) of any visible text.'
      : `User language hint: "${params.languageHint}". Still detect and report the actual language(s) visible in the image accurately.`;

  const promptText = [
    'Analyze the provided image and perform two distinct tasks:',
    '1) Extract all visible printed text and legible handwritten text verbatim, preserving original line breaks, paragraph breaks, Unicode characters, and original scripts. Do NOT invent or guess unreadable words. If no readable text exists in the image, return an empty string "" for extractedText.',
    '2) Write a concise, objective description of the visual scene, document layout, objects, or context in imageDescription.',
    '3) Identify the primary language(s) of the extracted text in detectedLanguage (or "None" if no readable text exists).',
    '4) Assess text legibility ("clear", "partial", "unreadable", or "no-text") and include helpful warnings if the image is blurry, cropped, low-contrast, handwritten and partially illegible, or contains no readable text.',
    languageContext,
  ].join('\n');

  const candidateModels =
    config.visionModel === 'gemini-4-hydrogen'
      ? ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
      : [config.visionModel];

  let response;
  let usedModel = config.visionModel;
  let lastError: unknown;

  for (let modelIndex = 0; modelIndex < candidateModels.length; modelIndex += 1) {
    const targetModel = candidateModels[modelIndex];
    const hasFallbackModel = modelIndex < candidateModels.length - 1;
    // Try primary once before failing over to fallback; allow one retry on final model
    const maxAttempts = hasFallbackModel ? 1 : 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const attemptTimeoutMs = hasFallbackModel ? 15_000 : 35_000;
      try {
        response = await client.models.generateContent({
          model: targetModel,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.base64Data,
                },
              },
              {
                text: promptText,
              },
            ],
          },
          config: {
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            thinkingConfig: {
              thinkingLevel:
                targetModel === 'gemini-3.5-flash-lite'
                  ? ThinkingLevel.MINIMAL
                  : ThinkingLevel.LOW,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                extractedText: {
                  type: Type.STRING,
                  description:
                    'Verbatim extracted printed or legible handwritten text preserving line breaks and original scripts. Empty string if no readable text is present.',
                },
                imageDescription: {
                  type: Type.STRING,
                  description:
                    'Objective description of the visual contents, subject, and layout of the image.',
                },
                detectedLanguage: {
                  type: Type.STRING,
                  description:
                    'Detected language(s) of the extracted text, or "None" if no text is present.',
                },
                textLegibility: {
                  type: Type.STRING,
                  description: 'One of: clear, partial, unreadable, no-text.',
                },
                warnings: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    'Honest warnings about blur, partial illegibility, handwriting ambiguity, or missing text.',
                },
              },
              required: [
                'extractedText',
                'imageDescription',
                'detectedLanguage',
                'textLegibility',
                'warnings',
              ],
            },
          },
        });
        usedModel = targetModel;
        lastError = undefined;
        break;
      } catch (err) {
        lastError = err;
        const details = getUpstreamErrorDetails(err);
        const isTimeout =
          err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
        const isTransient =
          isTimeout || details.status === 500 || details.status === 502 || details.status === 503;

        if (isTransient && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
          continue;
        }

        if ((isTransient || details.status === 404) && hasFallbackModel) {
          console.warn(
            `[CONVERTIQ Vision] ${targetModel} ${isTimeout ? 'timed out' : `returned ${details.status}`}; falling back to ${candidateModels[modelIndex + 1]}.`
          );
          break;
        }
      }
    }

    if (response) {
      break;
    }
  }

  if (!response && lastError !== undefined) {
    const details = getUpstreamErrorDetails(lastError);
    console.error('[CONVERTIQ Vision Upstream Error]', details.status, details.message);

    if (details.status === 400) {
      throw new ImageServiceError(
        400,
        'INVALID_IMAGE_INPUT',
        `The image or request parameters could not be processed by Gemini (${details.message}).`
      );
    }
    if (details.status === 401) {
      throw new ImageServiceError(
        401,
        'UPSTREAM_UNAUTHORIZED',
        'Gemini API key is invalid or unauthorized. Check GEMINI_API_KEY in Settings > Secrets.'
      );
    }
    if (details.status === 403) {
      throw new ImageServiceError(
        403,
        'UPSTREAM_FORBIDDEN',
        'Gemini API access was denied for the configured key or model. Verify permissions in Settings > Secrets.'
      );
    }
    if (details.status === 404) {
      throw new ImageServiceError(
        404,
        'MODEL_UNAVAILABLE',
        `Configured vision model (${config.visionModel}) was not found or is unavailable.`
      );
    }
    if (details.status === 429) {
      throw new ImageServiceError(
        429,
        'UPSTREAM_RATE_LIMIT',
        'Gemini API quota or rate limit exceeded. Please wait briefly and try again.'
      );
    }
    if (details.status === 500 || details.status === 502 || details.status === 503) {
      throw new ImageServiceError(
        500,
        'UPSTREAM_SERVER_ERROR',
        'Gemini vision service encountered an internal error or temporary overload. Please retry in a few moments.'
      );
    }

    const safeDetail = details.status
      ? `Upstream status ${details.status}: ${details.message}`
      : details.message;

    throw new ImageServiceError(
      500,
      'UPSTREAM_VISION_FAILURE',
      `Image analysis failed due to an upstream Gemini API error (${safeDetail}).`
    );
  }

  const rawText = response?.text?.trim();
  if (!rawText) {
    const finishReason = response?.candidates?.[0]?.finishReason;
    throw new ImageServiceError(
      424,
      'EMPTY_VISION_RESPONSE',
      finishReason
        ? `No analysis output was returned (finish reason: ${finishReason}).`
        : 'No analysis output was returned by Gemini.'
    );
  }

  const { payload: parsed, fallbackWarning } = parseGeminiVisionText(rawText);

  const extractedText = typeof parsed.extractedText === 'string' ? parsed.extractedText : '';
  const imageDescription =
    typeof parsed.imageDescription === 'string' ? parsed.imageDescription.trim() : '';

  const rawLang =
    typeof parsed.detectedLanguage === 'string' ? parsed.detectedLanguage.trim() : '';
  const detectedLanguage =
    rawLang && rawLang.toLowerCase() !== 'none' && rawLang.toLowerCase() !== 'n/a'
      ? rawLang
      : null;

  const warnings: string[] = Array.isArray(parsed.warnings)
    ? parsed.warnings
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  if (fallbackWarning && !warnings.includes(fallbackWarning)) {
    warnings.push(fallbackWarning);
  }

  const legibility =
    typeof parsed.textLegibility === 'string' ? parsed.textLegibility.trim().toLowerCase() : '';

  if (
    (legibility === 'no-text' || extractedText.trim() === '') &&
    !warnings.some((w) => w.toLowerCase().includes('no readable text'))
  ) {
    warnings.push('No readable text was detected in this image.');
  } else if (
    legibility === 'unreadable' &&
    !warnings.some((w) => w.toLowerCase().includes('unreadable') || w.toLowerCase().includes('illegible'))
  ) {
    warnings.push('Image text appears unreadable or too degraded for reliable extraction.');
  }

  return {
    success: true,
    extractedText,
    imageDescription,
    detectedLanguage,
    warnings,
    model: usedModel,
    processingTimeMs: Date.now() - startedAt,
  };
}
