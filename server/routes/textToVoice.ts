import crypto from 'node:crypto';
import express, { Router } from 'express';
import { getServerConfig, VERIFIED_TTS_VOICES } from '../config/env.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyCookieCsrfMiddleware } from '../middleware/security.ts';
import { synthesizeSpeechWithGemini, TtsServiceError } from '../services/geminiTts.ts';
import { recordConversionFailure, recordConversionSuccess } from '../services/postgresStore.ts';
import {
  computeFileExpirationDate,
  deletePrivateObject,
  putPrivateObject,
  sanitizeFilename,
} from '../services/privateStorage.ts';
import { validateServerTtsPayload } from '../utils/ttsValidation.ts';
import { requireSessionAuth, type AuthenticatedRequest } from './auth.ts';

const ttsRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
});

export function createTextToVoiceRouter(): Router {
  const router = Router();

  router.get('/text-to-voice/config', (_req, res) => {
    const config = getServerConfig();
    res.json({
      configured: Boolean(config.geminiApiKey),
      maxCharacters: config.ttsMaxCharacters,
      voices: VERIFIED_TTS_VOICES,
    });
  });

  router.post(
    '/text-to-voice',
    requireSessionAuth,
    verifyCookieCsrfMiddleware,
    ttsRateLimiter,
    express.json({ limit: '64kb' }),
    async (req: AuthenticatedRequest, res, next) => {
      const startedAt = Date.now();
      const userId = req.dbUser!.id;
      const config = getServerConfig();
      const validation = validateServerTtsPayload(req.body, config.ttsMaxCharacters);

      if (!validation.valid) {
        await recordConversionFailure({
          userId,
          conversionType: 'text_to_voice',
          originalFilename: null,
          inputMetadata: {},
          errorCode: 'VALIDATION_ERROR',
          errorDetails: validation.error,
          processingDurationMs: Date.now() - startedAt,
          apiEndpoint: '/api/text-to-voice',
          httpStatus: 400,
          safeDiagnostics: { stage: 'validation' },
        });
        res.status(400).json({
          error: validation.error,
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const inputMeta = {
        textPreview: validation.data.text.slice(0, 400),
        characterCount: validation.data.text.length,
        voice: validation.data.voice,
        language: validation.data.language,
      };

      let storedKey: string | null = null;
      try {
        const result = await synthesizeSpeechWithGemini(validation.data);

        const audioBuffer = Buffer.from(result.audioBase64, 'base64');
        const ext = result.mimeType.includes('wav')
          ? 'wav'
          : result.mimeType.includes('mpeg') || result.mimeType.includes('mp3')
          ? 'mp3'
          : 'wav';
        const outputFilename = sanitizeFilename(
          `speech-${result.selectedVoice.toLowerCase()}.${ext}`,
          result.mimeType
        );
        const fileId = crypto.randomUUID();
        const stored = await putPrivateObject({
          userId,
          fileId,
          mimeType: result.mimeType,
          buffer: audioBuffer,
        });
        storedKey = stored.privateStorageKey;

        const usageUnits = Math.max(1, Math.ceil(validation.data.text.length / 100));
        const { conversionId } = await recordConversionSuccess({
          userId,
          conversionType: 'text_to_voice',
          originalFilename: outputFilename,
          inputMetadata: inputMeta,
          outputMetadata: {
            selectedLanguage: result.selectedLanguage,
            selectedVoice: result.selectedVoice,
            mimeType: result.mimeType,
            warnings: result.warnings,
            model: result.model,
            outputSizeBytes: stored.fileSize,
          },
          searchText: `${outputFilename}\n${validation.data.text}`,
          processingDurationMs: result.processingTimeMs,
          usageUnits,
          apiEndpoint: '/api/text-to-voice',
          safeDiagnostics: {
            model: result.model,
            processingTimeMs: result.processingTimeMs,
          },
          fileRecords: [
            {
              id: fileId,
              originalFilename: outputFilename,
              fileType: result.mimeType,
              fileSize: stored.fileSize,
              storageBucket: stored.storageBucket,
              privateStorageKey: stored.privateStorageKey,
              fileRole: 'output',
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

        const errorCode = err instanceof TtsServiceError ? err.code : 'TTS_FAILED';
        const httpStatus = err instanceof TtsServiceError ? err.statusCode : 500;
        const errorDetails = err instanceof Error ? err.message : 'Speech generation failed.';

        await recordConversionFailure({
          userId,
          conversionType: 'text_to_voice',
          originalFilename: null,
          inputMetadata: inputMeta,
          errorCode,
          errorDetails,
          processingDurationMs: Date.now() - startedAt,
          apiEndpoint: '/api/text-to-voice',
          httpStatus,
          safeDiagnostics: { stage: 'gemini_or_persistence' },
        });

        next(err);
      }
    }
  );

  return router;
}
