import type { TextToVoiceResult } from '../types/conversion';

export interface SynthesizeSpeechPayload {
  text: string;
  language: string;
  voice: string;
}

interface TtsApiSuccessResponse {
  audioBase64: string;
  mimeType: string;
  selectedLanguage: string;
  selectedVoice: string;
  model: string;
  warnings?: string[];
  processingTimeMs?: number;
}

interface TtsApiErrorResponse {
  error?: string;
  code?: string;
}

export class TtsClientError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'TTS_REQUEST_FAILED', status = 500) {
    super(message);
    this.name = 'TtsClientError';
    this.code = code;
    this.status = status;
  }
}

export function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export async function synthesizeSpeech(
  payload: SynthesizeSpeechPayload,
  signal?: AbortSignal
): Promise<TextToVoiceResult> {
  let response: Response;
  try {
    response = await fetch('/api/text-to-voice', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'CONVERTIQ-Auth',
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new TtsClientError('Speech generation was cancelled.', 'ABORTED', 0);
    }
    throw new TtsClientError(
      'Unable to reach the CONVERTIQ server. Check your network connection and try again.',
      'NETWORK_ERROR',
      0
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new TtsClientError(
      `Server returned an unexpected response (HTTP ${response.status}).`,
      'INVALID_SERVER_RESPONSE',
      response.status
    );
  }

  if (!response.ok) {
    const errPayload = data as TtsApiErrorResponse;
    throw new TtsClientError(
      errPayload.error || `Speech generation failed (HTTP ${response.status}).`,
      errPayload.code || 'TTS_API_ERROR',
      response.status
    );
  }

  const success = data as TtsApiSuccessResponse;
  if (!success.audioBase64 || !success.mimeType) {
    throw new TtsClientError(
      'Server response did not include playable audio data.',
      'MISSING_AUDIO_DATA',
      response.status
    );
  }

  const audioUrl = base64ToBlobUrl(success.audioBase64, success.mimeType);

  return {
    audioUrl,
    mimeType: success.mimeType,
    selectedLanguage: success.selectedLanguage,
    selectedVoice: success.selectedVoice,
    model: success.model,
    warnings: Array.isArray(success.warnings) ? success.warnings : [],
    processingTimeMs: success.processingTimeMs,
  };
}
