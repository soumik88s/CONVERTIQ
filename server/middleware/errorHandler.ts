import type { NextFunction, Request, Response } from 'express';
import { ImageServiceError } from '../services/geminiImage.ts';
import { TtsServiceError } from '../services/geminiTts.ts';
import { VoiceServiceError } from '../services/geminiAudio.ts';
import { DatabaseServiceError } from '../services/postgresStore.ts';

export function apiErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (
    err &&
    typeof err === 'object' &&
    ('type' in err && (err as { type?: string }).type === 'entity.too.large')
  ) {
    res.status(413).json({
      success: false,
      error: 'Request payload exceeds the maximum allowed upload size.',
      code: 'PAYLOAD_TOO_LARGE',
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      success: false,
      error: 'Invalid JSON request payload.',
      code: 'INVALID_JSON',
    });
    return;
  }

  if (
    err instanceof TtsServiceError ||
    err instanceof ImageServiceError ||
    err instanceof VoiceServiceError ||
    err instanceof DatabaseServiceError
  ) {
    res.status(err.statusCode).json({
      success: false,
      error: err.message,
      code: err.code,
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  // Log error metadata without user content or secrets
  console.error('[CONVERTIQ API Error]', message);

  res.status(500).json({
    success: false,
    error: 'An unexpected server error occurred while processing your request.',
    code: 'INTERNAL_SERVER_ERROR',
  });
}
