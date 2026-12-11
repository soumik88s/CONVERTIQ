import crypto from 'node:crypto';
import express, { Router } from 'express';
import { getServerConfig } from '../config/env.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyCookieCsrfMiddleware } from '../middleware/security.ts';
import { analyzeImageWithGemini, ImageServiceError } from '../services/geminiImage.ts';
import { recordConversionFailure, recordConversionSuccess } from '../services/postgresStore.ts';
import {
  computeFileExpirationDate,
  deletePrivateObject,
  putPrivateObject,
  sanitizeFilename,
} from '../services/privateStorage.ts';
import { validateServerImagePayload } from '../utils/imageValidation.ts';
import { requireSessionAuth, type AuthenticatedRequest } from './auth.ts';

const imageRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
});

export function createImageToTextRouter(): Router {
  const router = Router();

  router.post(
    '/image-to-text',
    requireSessionAuth,
    verifyCookieCsrfMiddleware,
    imageRateLimiter,
    express.json({ limit: '15mb' }),
    async (req: AuthenticatedRequest, res, next) => {
      const startedAt = Date.now();
      const userId = req.dbUser!.id;
      const config = getServerConfig();
      const validation = validateServerImagePayload(req.body, config.imageMaxBytes);

      if (!validation.valid) {
        await recordConversionFailure({
          userId,
          conversionType: 'image_to_text',
          originalFilename: null,
          inputMetadata: {},
          errorCode: 'VALIDATION_ERROR',
          errorDetails: validation.error,
          processingDurationMs: Date.now() - startedAt,
          apiEndpoint: '/api/image-to-text',
          httpStatus: validation.statusCode,
          safeDiagnostics: { stage: 'validation' },
        });
        res.status(validation.statusCode).json({
          success: false,
          error: validation.error,
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const safeFilename = sanitizeFilename(validation.data.fileName, validation.data.mimeType);
      const inputMeta = {
        mimeType: validation.data.mimeType,
        fileSize: validation.data.imageBuffer.length,
        languageHint: validation.data.languageHint,
      };

      let storedKey: string | null = null;
      try {
        const result = await analyzeImageWithGemini({
          base64Data: validation.data.base64Data,
          mimeType: validation.data.mimeType,
          languageHint: validation.data.languageHint,
        });

        const fileId = crypto.randomUUID();
        const stored = await putPrivateObject({
          userId,
          fileId,
          mimeType: validation.data.mimeType,
          buffer: validation.data.imageBuffer,
        });
        storedKey = stored.privateStorageKey;

        const usageUnits = Math.max(1, Math.ceil(validation.data.imageBuffer.length / 10240));
        const { conversionId } = await recordConversionSuccess({
          userId,
          conversionType: 'image_to_text',
          originalFilename: safeFilename,
          inputMetadata: inputMeta,
          outputMetadata: {
            extractedText: result.extractedText,
            imageDescription: result.imageDescription,
            detectedLanguage: result.detectedLanguage,
            warnings: result.warnings,
            model: result.model,
          },
          searchText: `${safeFilename}\n${result.extractedText}\n${result.imageDescription}`,
          processingDurationMs: result.processingTimeMs,
          usageUnits,
          apiEndpoint: '/api/image-to-text',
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

        res.status(200).json({
          success: true,
          conversionId,
          extractedText: result.extractedText,
          imageDescription: result.imageDescription,
          detectedLanguage: result.detectedLanguage,
          warnings: result.warnings,
          model: result.model,
          processingTimeMs: result.processingTimeMs,
        });
      } catch (err) {
        if (storedKey) {
          await deletePrivateObject(storedKey);
        }

        const errorCode = err instanceof ImageServiceError ? err.code : 'IMAGE_ANALYSIS_FAILED';
        const httpStatus = err instanceof ImageServiceError ? err.statusCode : 500;
        const errorDetails = err instanceof Error ? err.message : 'Image analysis failed.';

        await recordConversionFailure({
          userId,
          conversionType: 'image_to_text',
          originalFilename: safeFilename,
          inputMetadata: inputMeta,
          errorCode,
          errorDetails,
          processingDurationMs: Date.now() - startedAt,
          apiEndpoint: '/api/image-to-text',
          httpStatus,
          safeDiagnostics: { stage: 'gemini_or_persistence' },
        });

        next(err);
      }
    }
  );

  return router;
}
