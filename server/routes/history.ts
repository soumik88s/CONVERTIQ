import express, { Router } from 'express';
import { CONVERSION_TYPES, type ConversionType } from '../../src/db/schema.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyCookieCsrfMiddleware } from '../middleware/security.ts';
import {
  deleteAllUserConversions,
  deleteUserConversion,
  getOwnedFileById,
  listUserConversions,
} from '../services/postgresStore.ts';
import {
  createSignedDownloadUrl,
  readPrivateObject,
  sanitizeFilename,
  verifySignedDownloadParams,
} from '../services/privateStorage.ts';
import { requireSessionAuth, type AuthenticatedRequest } from './auth.ts';

const historyRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createHistoryRouter(): Router {
  const router = Router();

  router.get(
    '/history',
    requireSessionAuth,
    historyRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const userId = req.dbUser!.id;
        const rawType = typeof req.query.type === 'string' ? req.query.type.trim() : 'all';
        const validType: ConversionType | 'all' =
          rawType === 'all' || (CONVERSION_TYPES as readonly string[]).includes(rawType)
            ? (rawType as ConversionType | 'all')
            : 'all';

        const search =
          typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
        const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest';

        const parsedPage = Number.parseInt(String(req.query.page ?? '1'), 10);
        const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

        const parsedPageSize = Number.parseInt(String(req.query.pageSize ?? '10'), 10);
        const pageSize =
          Number.isFinite(parsedPageSize) && parsedPageSize >= 1 && parsedPage <= 50
            ? parsedPageSize
            : 10;

        const { total, items } = await listUserConversions({
          userId,
          type: validType,
          search,
          sort,
          page,
          pageSize,
        });

        const now = new Date();
        const totalPages = Math.max(1, Math.ceil(total / pageSize));

        res.json({
          success: true,
          page,
          pageSize,
          total,
          totalPages,
          items: items.map((item) => ({
            id: item.id,
            conversionType: item.conversionType,
            originalFilename: item.originalFilename,
            inputMetadata: item.inputMetadata,
            outputMetadata: item.outputMetadata,
            processingStatus: item.processingStatus,
            errorDetails: item.errorDetails,
            processingDurationMs: item.processingDurationMs,
            createdAt: item.createdAt.toISOString(),
            files: item.files.map((f) => {
              const expired = Boolean(f.expiresAt && f.expiresAt <= now);
              const signed = !expired
                ? createSignedDownloadUrl({ fileId: f.id, userId })
                : null;
              return {
                id: f.id,
                originalFilename: f.originalFilename,
                fileType: f.fileType,
                fileSize: f.fileSize,
                fileRole: f.fileRole,
                expired,
                expiresAt: f.expiresAt ? f.expiresAt.toISOString() : null,
                downloadUrl: signed?.url ?? null,
                downloadExpiresAt: signed?.expiresAt ?? null,
                createdAt: f.createdAt.toISOString(),
              };
            }),
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/history/:conversionId',
    requireSessionAuth,
    verifyCookieCsrfMiddleware,
    historyRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const conversionId = req.params.conversionId;
        if (!UUID_REGEX.test(conversionId)) {
          res.status(400).json({
            success: false,
            error: 'Invalid conversion record ID.',
            code: 'INVALID_CONVERSION_ID',
          });
          return;
        }

        const result = await deleteUserConversion(req.dbUser!.id, conversionId);
        if (!result.deleted) {
          res.status(404).json({
            success: false,
            error: 'Conversion record not found or not owned by your account.',
            code: 'CONVERSION_NOT_FOUND',
          });
          return;
        }

        res.json({
          success: true,
          deletedId: conversionId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/history',
    requireSessionAuth,
    verifyCookieCsrfMiddleware,
    historyRateLimiter,
    express.json({ limit: '4kb' }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const confirmed =
          req.body?.confirm === true || req.header('x-confirm-delete-all') === 'true';
        if (!confirmed) {
          res.status(400).json({
            success: false,
            error: 'Explicit confirmation is required to clear all conversion history.',
            code: 'CONFIRMATION_REQUIRED',
          });
          return;
        }

        const result = await deleteAllUserConversions(req.dbUser!.id);
        res.json({
          success: true,
          deletedCount: result.deletedCount,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/files/:fileId/download',
    requireSessionAuth,
    historyRateLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const fileId = req.params.fileId;
        const expiresRaw = typeof req.query.expires === 'string' ? req.query.expires : '';
        const sigRaw = typeof req.query.sig === 'string' ? req.query.sig : '';

        if (!UUID_REGEX.test(fileId)) {
          res.status(400).json({
            success: false,
            error: 'Invalid file identifier.',
            code: 'INVALID_FILE_ID',
          });
          return;
        }

        const userId = req.dbUser!.id;
        const sigValid = verifySignedDownloadParams({
          fileId,
          userId,
          expiresRaw,
          sigRaw,
        });

        if (!sigValid) {
          res.status(403).json({
            success: false,
            error: 'Download link signature is invalid or expired. Refresh history for a new link.',
            code: 'INVALID_SIGNED_URL',
          });
          return;
        }

        const fileRecord = await getOwnedFileById(userId, fileId);
        if (!fileRecord) {
          res.status(404).json({
            success: false,
            error: 'File not found or not owned by your account.',
            code: 'FILE_NOT_FOUND',
          });
          return;
        }

        if (fileRecord.expiresAt && fileRecord.expiresAt <= new Date()) {
          res.status(410).json({
            success: false,
            error: 'This file has expired and is scheduled for automatic cleanup.',
            code: 'FILE_EXPIRED',
          });
          return;
        }

        const buffer = await readPrivateObject(fileRecord.privateStorageKey);
        const safeName = sanitizeFilename(fileRecord.originalFilename, fileRecord.fileType);

        res.setHeader('Content-Type', fileRecord.fileType);
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(buffer);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          res.status(404).json({
            success: false,
            error: 'Stored file binary is no longer available.',
            code: 'STORAGE_OBJECT_MISSING',
          });
          return;
        }
        next(err);
      }
    }
  );

  return router;
}
