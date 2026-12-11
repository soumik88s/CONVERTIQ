import crypto from 'node:crypto';
import express, { Router } from 'express';
import { getServerConfig } from '../config/env.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyCookieCsrfMiddleware } from '../middleware/security.ts';
import { transcribeAudioWithGemini, VoiceServiceError } from '../services/geminiAudio.ts';
import { recordConversionFailure, recordConversionSuccess } from '../services/postgresStore.ts';
import {
  computeFileExpirationDate,
  deletePrivateObject,
  putPrivateObject,
  sanitizeFilename,
} from '../services/privateStorage.ts';
import { validateServerAudioPayload } from '../utils/audioValidation.ts';
import { requireSessionAuth, type AuthenticatedRequest } from './auth.ts';

const voiceRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
});

export function createVoiceToTextRouter(): Router {
  const router = Router();

  router.post(
    '/voice-to-text',
    requireSessionAuth,
    verifyCookieCsrfMiddleware,
    voiceRateLimiter,
    express.json({ limit: '36mb' }),
    async (req: AuthenticatedRequest, res, next) => {
      const startedAt = Date.now();
      const userId = req.dbUser!.id;
      const config = getServerConfig();
      const validation = validateServerAudioPayload(req.body, config.audioMaxBytes);

      if (!validation.valid) {
        await recordConversionFailure({
          userId,
          conversionType: 'voice_to_text',
          originalFilename: null,
          inputMetadata: {},
          errorCode: 'VALIDATION_ERROR',
          errorDetails: validation.error,
          processingDurationMs: Date.now() - startedAt,
          apiEndpoint: '/api/voice-to-text',
          httpStatus: validation.statusCode,
          safeDiagnostics: { stage: 'validation' },
        });
        res.status(validation.statusCode).json({
          error: validation.error,
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const safeFilename = sanitizeFilename(validation.data.fileName, validation.data.mimeType);
      const inputMeta = {
        mimeType: validation.data.mimeType,
        fileSize: validation.data.audioBuffer.length,
        languageHint: validation.data.languageHint,
      };

      let storedKey: string | null = null;
      try {
        const result = await transcribeAudioWithGemini({
          base64Data: validation.data.base64Data,
          mimeType: validation.data.mimeType,
          languageHint: validation.data.languageHint,
        });

        const fileId = crypto.randomUUID();
        const stored = await putPrivateObject({
          userId,
          fileId,
          mimeType: validation.data.mimeType,
          buffer: validation.data.audioBuffer,
        });
        storedKey = stored.privateStorageKey;

        const usageUnits = Math.max(1, Math.ceil(validation.data.audioBuffer.length / 25600));
        const { conversionId } = await recordConversionSuccess({
          userId,
          conversionType: 'voice_to_text',
          originalFilename: safeFilename,
          inputMetadata: inputMeta,
          outputMetadata: {
            transcription: result.transcription,
            detectedLanguage: result.detectedLanguage,
            warnings: result.warnings,
            model: result.model,
          },
          searchText: `${safeFilename}\n${result.transcription}`,
          processingDurationMs: result.processingTimeMs,
          usageUnits,
          apiEndpoint: '/api/voice-to-text',
          safeDiagnostics: {
            model: result.model,
            processingTimeMs: result.processingTimeMs,
          },
          fileRecords: [
            {
              id: fileId,
              originalFilename: safeFilename,
              fileType: validation.data.mimeType,
              fileSize: stored.fileSize,
              storageBucket: stored.storageBucket,
              privateStorageKey: stored.privateStorageKey,
              fileRole: 'input',
              expiresAt: computeFileExpirationDate(),
            },
          ],
        });

        res.json({
          conversionId,
          ...result,
        });
      } catch (err) {
        if (storedKey) {
          await deletePrivateObject(storedKey);
        }

        const errorCode = err instanceof VoiceServiceError ? err.code : 'VOICE_TRANSCRIPTION_FAILED';
        const httpStatus = err instanceof VoiceServiceError ? err.statusCode : 500;
        const errorDetails = err instanceof Error ? err.message : 'Voice transcription failed.';

        await recordConversionFailure({
          userId,
          conversionType: 'voice_to_text',
          originalFilename: safeFilename,
          inputMetadata: inputMeta,
          errorCode,
          errorDetails,
          processingDurationMs: Date.now() - startedAt,
          apiEndpoint: '/api/voice-to-text',
          httpStatus,
          safeDiagnostics: { stage: 'gemini_or_persistence' },
        });

        next(err);
      }
    }
  );

  return router;
}
