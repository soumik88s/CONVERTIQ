import express, { Router } from 'express';
import { ACCOUNT_STATUSES, USER_ROLES, type AccountStatus, type UserRole } from '../../src/db/schema.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyCookieCsrfMiddleware } from '../middleware/security.ts';
import {
  adminUpdateUser,
  cleanupExpiredFilesAndSessions,
  getAdminOverview,
} from '../services/postgresStore.ts';
import { requireAdminAuth, requireSessionAuth, type AuthenticatedRequest } from './auth.ts';

const adminRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 40,
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createAdminRouter(): Router {
  const router = Router();

  router.use('/admin', requireSessionAuth, requireAdminAuth, adminRateLimiter);

  router.get('/admin/overview', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsedPage = Number.parseInt(String(req.query.page ?? '1'), 10);
      const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

      const parsedPageSize = Number.parseInt(String(req.query.pageSize ?? '15'), 10);
      const pageSize =
        Number.isFinite(parsedPageSize) && parsedPageSize >= 1 && parsedPageSize <= 50
          ? parsedPageSize
          : 15;

      const search =
        typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';

      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
      const statusFilter: AccountStatus | 'all' =
        rawStatus === 'all' || (ACCOUNT_STATUSES as readonly string[]).includes(rawStatus)
          ? (rawStatus as AccountStatus | 'all')
          : 'all';

      const overview = await getAdminOverview({
        page,
        pageSize,
        search,
        statusFilter,
      });

      res.json({
        success: true,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(overview.usersList.total / pageSize)),
        ...overview,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/users/:userId',
    verifyCookieCsrfMiddleware,
    express.json({ limit: '8kb' }),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const targetUserId = req.params.userId;
        if (!UUID_REGEX.test(targetUserId)) {
          res.status(400).json({
            success: false,
            error: 'Invalid target user ID.',
            code: 'INVALID_USER_ID',
          });
          return;
        }

        const body = req.body as { accountStatus?: unknown; role?: unknown };
        let accountStatus: AccountStatus | undefined;
        let role: UserRole | undefined;

        if (body.accountStatus !== undefined) {
          if (
            typeof body.accountStatus !== 'string' ||
            !(ACCOUNT_STATUSES as readonly string[]).includes(body.accountStatus)
          ) {
            res.status(400).json({
              success: false,
              error: 'Invalid account status.',
              code: 'VALIDATION_ERROR',
            });
            return;
          }
          accountStatus = body.accountStatus as AccountStatus;
        }

        if (body.role !== undefined) {
          if (
            typeof body.role !== 'string' ||
            !(USER_ROLES as readonly string[]).includes(body.role)
          ) {
            res.status(400).json({
              success: false,
              error: 'Invalid user role.',
              code: 'VALIDATION_ERROR',
            });
            return;
          }
          role = body.role as UserRole;
        }

        if (!accountStatus && !role) {
          res.status(400).json({
            success: false,
            error: 'Provide accountStatus or role to update.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const updatedUser = await adminUpdateUser({
          targetUserId,
          actingAdminId: req.dbUser!.id,
          accountStatus,
          role,
        });

        res.json({
          success: true,
          user: updatedUser,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/storage/cleanup',
    verifyCookieCsrfMiddleware,
    async (_req, res, next) => {
      try {
        const result = await cleanupExpiredFilesAndSessions();
        res.json({
          success: true,
          ...result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
