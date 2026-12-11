import type { ImageToTextResult } from '../types/conversion';

interface ImageApiErrorResponse {
  success?: unknown;
  error?: unknown;
  message?: unknown;
  code?: unknown;
}

export class ImageClientError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'IMAGE_REQUEST_FAILED', status = 500) {
    super(message);
    this.name = 'ImageClientError';
    this.code = code;
    this.status = status;
  }
}

export async function fileToBase64(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...slice));
  }

  return window.btoa(chunks.join(''));
}

function isHtmlPayload(rawText: string, contentType: string): boolean {
  const normalizedType = contentType.toLowerCase();
  if (normalizedType.includes('text/html') || normalizedType.includes('application/xhtml+xml')) {
    return true;
  }
  const trimmed = rawText.trim().toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
}

function normalizeImageResult(data: unknown): ImageToTextResult {
  if (typeof data === 'string') {
    return {
      success: true,
      extractedText: data,
      imageDescription: '',
      detectedLanguage: null,
      warnings: [],
    };
  }

  const parsed =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};

  const extractedText = typeof parsed.extractedText === 'string' ? parsed.extractedText : '';
  const imageDescription =
    typeof parsed.imageDescription === 'string' ? parsed.imageDescription : '';

  const rawLanguage =
    typeof parsed.detectedLanguage === 'string' ? parsed.detectedLanguage.trim() : '';
  const detectedLanguage =
    rawLanguage && rawLanguage.toLowerCase() !== 'none' && rawLanguage.toLowerCase() !== 'n/a'
      ? rawLanguage
      : null;

  const warnings = Array.isArray(parsed.warnings)
    ? parsed.warnings
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  return {
    success: typeof parsed.success === 'boolean' ? parsed.success : true,
    extractedText,
    imageDescription,
    detectedLanguage,
    warnings,
    model: typeof parsed.model === 'string' ? parsed.model : undefined,
    processingTimeMs:
      typeof parsed.processingTimeMs === 'number' ? parsed.processingTimeMs : undefined,
  };
}

export function parseImageApiResponseBody(params: {
  rawText: string;
  contentType: string;
  status: number;
  ok: boolean;
}): ImageToTextResult {
  const { rawText, contentType, status, ok } = params;
  const trimmed = rawText.trim();

  if (isHtmlPayload(rawText, contentType)) {
    throw new ImageClientError(
      `The server returned an HTML page instead of an API response (HTTP ${status}). Verify the backend /api/image-to-text route is active.`,
      'UNEXPECTED_HTML_RESPONSE',
      status
    );
  }

  if (!trimmed) {
    if (!ok) {
      throw new ImageClientError(
        `Image analysis failed with an empty error response (HTTP ${status}).`,
        'IMAGE_API_ERROR',
        status
      );
    }
    throw new ImageClientError(
      'The server returned an empty response body (HTTP 200).',
      'EMPTY_SERVER_RESPONSE',
      status
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    if (!ok) {
      throw new ImageClientError(
        `Image analysis failed (HTTP ${status}): ${trimmed.slice(0, 180)}`,
        'IMAGE_API_ERROR',
        status
      );
    }

    if (contentType.toLowerCase().includes('text/plain')) {
      return {
        success: true,
        extractedText: trimmed,
        imageDescription: '',
        detectedLanguage: null,
        warnings: ['Server returned plain text rather than structured JSON.'],
      };
    }

    throw new ImageClientError(
      `Failed to parse JSON response from /api/image-to-text (HTTP ${status}).`,
      'INVALID_JSON_RESPONSE',
      status
    );
  }

  const record =
    parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)
      ? (parsedJson as ImageApiErrorResponse)
      : null;

  if (!ok || (record && record.success === false)) {
    const serverMessage =
      typeof record?.error === 'string' && record.error.trim()
        ? record.error.trim()
        : typeof record?.message === 'string' && record.message.trim()
          ? record.message.trim()
          : `Image analysis failed (HTTP ${status}).`;
    const serverCode =
      typeof record?.code === 'string' && record.code.trim()
        ? record.code.trim()
        : 'IMAGE_API_ERROR';

    throw new ImageClientError(serverMessage, serverCode, status);
  }

  return normalizeImageResult(parsedJson);
}

export async function analyzeImageFile(
  params: { file: File; languageHint: string },
  signal?: AbortSignal
): Promise<ImageToTextResult> {
  const imageBase64 = await fileToBase64(params.file);

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 60_000);
  const onCallerAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onCallerAbort, { once: true });

  let response: Response;
  try {
    response = await fetch('/api/image-to-text', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'CONVERTIQ-Auth',
      },
      body: JSON.stringify({
        imageBase64,
        mimeType: params.file.type,
        fileName: params.file.name,
        languageHint: params.languageHint,
      }),
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (signal?.aborted) {
        throw new ImageClientError('Image analysis was cancelled.', 'ABORTED', 0);
      }
      throw new ImageClientError(
        'Image analysis timed out waiting for the server. Please try again.',
        'REQUEST_TIMEOUT',
        504
      );
    }
    throw new ImageClientError(
      'Unable to reach the CONVERTIQ server. Check your network connection and try again.',
      'NETWORK_ERROR',
      0
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onCallerAbort);
  }

  const rawText = await response.text();
  const contentType = response.headers.get('content-type') || '';

  return parseImageApiResponseBody({
    rawText,
    contentType,
    status: response.status,
    ok: response.ok,
  });
}
