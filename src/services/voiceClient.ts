import type { VoiceToTextResult } from '../types/conversion';
import { fileToBase64 } from './imageClient';

interface VoiceApiErrorResponse {
  error?: string;
  code?: string;
}

export class VoiceClientError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'VOICE_REQUEST_FAILED', status = 500) {
    super(message);
    this.name = 'VoiceClientError';
    this.code = code;
    this.status = status;
  }
}

export async function transcribeAudioFile(
  params: { file: File; languageHint: string },
  signal?: AbortSignal
): Promise<VoiceToTextResult> {
  const audioBase64 = await fileToBase64(params.file);

  let response: Response;
  try {
    response = await fetch('/api/voice-to-text', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'CONVERTIQ-Auth',
      },
      body: JSON.stringify({
        audioBase64,
        mimeType: params.file.type,
        fileName: params.file.name,
        languageHint: params.languageHint,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new VoiceClientError('Audio transcription was cancelled.', 'ABORTED', 0);
    }
    throw new VoiceClientError(
      'Unable to reach the CONVERTIQ server. Check your network connection and try again.',
      'NETWORK_ERROR',
      0
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new VoiceClientError(
      `Server returned an unexpected response (HTTP ${response.status}).`,
      'INVALID_SERVER_RESPONSE',
      response.status
    );
  }

  if (!response.ok) {
    const errPayload = data as VoiceApiErrorResponse;
    throw new VoiceClientError(
      errPayload.error || `Audio transcription failed (HTTP ${response.status}).`,
      errPayload.code || 'VOICE_API_ERROR',
      response.status
    );
  }

  const parsed = data as Partial<VoiceToTextResult>;
  return {
    transcription: typeof parsed.transcription === 'string' ? parsed.transcription : '',
    detectedLanguage: typeof parsed.detectedLanguage === 'string' ? parsed.detectedLanguage : null,
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
    model: typeof parsed.model === 'string' ? parsed.model : undefined,
    processingTimeMs:
      typeof parsed.processingTimeMs === 'number' ? parsed.processingTimeMs : undefined,
  };
}
