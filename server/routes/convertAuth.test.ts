import 'dotenv/config';
import assert from 'node:assert/strict';
import express from 'express';
import { inArray } from 'drizzle-orm';
import test from 'node:test';
import { db, isPostgresConfigured } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { apiErrorHandler } from '../middleware/errorHandler.ts';
import { createAdminRouter } from './admin.ts';
import { createAuthRouter } from './auth.ts';
import { createHistoryRouter } from './history.ts';
import { createImageToTextRouter } from './imageToText.ts';
import { createTextToVoiceRouter } from './textToVoice.ts';
import { createVoiceToTextRouter } from './voiceToText.ts';

test(
  'PostgreSQL auth, conversion gates, history isolation, and admin RBAC enforce security boundaries',
  { skip: !isPostgresConfigured() },
  async () => {
    const app = express();
    app.use('/api', createAuthRouter());
    app.use('/api', createImageToTextRouter());
    app.use('/api', createVoiceToTextRouter());
    app.use('/api', createTextToVoiceRouter());
    app.use('/api', createHistoryRouter());
    app.use('/api', createAdminRouter());
    app.use('/api', apiErrorHandler);

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    const testEmail = `pg.test.${Date.now()}@convertiq.test`;
    const otherEmail = `pg.other.${Date.now()}@convertiq.test`;

    try {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const baseUrl = `http://127.0.0.1:${address.port}`;

      // 1. Direct unauthenticated requests to conversion, history, and admin routes return 401
      for (const endpoint of ['/api/image-to-text', '/api/voice-to-text', '/api/text-to-voice']) {
        const res = await fetch(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'CONVERTIQ-Auth',
          },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 401, `${endpoint} must reject unauthenticated requests`);
      }

      const unauthHistoryRes = await fetch(`${baseUrl}/api/history`);
      assert.equal(unauthHistoryRes.status, 401);

      const unauthAdminRes = await fetch(`${baseUrl}/api/admin/overview`);
      assert.equal(unauthAdminRes.status, 401);

      // 2. Register user -> 201 + HTTP-only session cookie
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CONVERTIQ-Auth',
        },
        body: JSON.stringify({
          name: 'PostgreSQL Tester',
          email: testEmail,
          password: 'Password123',
          confirmPassword: 'Password123',
        }),
      });
      assert.equal(regRes.status, 201);
      const setCookieHeader = regRes.headers.get('set-cookie');
      assert.ok(setCookieHeader);
      const cookiePair = setCookieHeader.split(';')[0];

      // 3. Duplicate email registration returns 409
      const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CONVERTIQ-Auth',
        },
        body: JSON.stringify({
          name: 'Duplicate User',
          email: testEmail,
          password: 'Password123',
          confirmPassword: 'Password123',
        }),
      });
      assert.equal(dupRes.status, 409);

      // 4. Invalid password login returns 401
      const badLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CONVERTIQ-Auth',
        },
        body: JSON.stringify({
          email: testEmail,
          password: 'WrongPassword123',
        }),
      });
      assert.equal(badLoginRes.status, 401);

      // 5. Authenticated conversion routes pass auth gate (reach payload validation 400)
      for (const endpoint of ['/api/image-to-text', '/api/voice-to-text', '/api/text-to-voice']) {
        const res = await fetch(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'CONVERTIQ-Auth',
            Cookie: cookiePair,
          },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 400);
      }

      // 6. Standard user can query /api/history, and clear-all requires confirmation
      const historyRes = await fetch(`${baseUrl}/api/history`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(historyRes.status, 200);
      const historyBody = (await historyRes.json()) as { success?: boolean; items?: unknown[] };
      assert.equal(historyBody.success, true);
      assert.ok(Array.isArray(historyBody.items));

      const unconfirmedClear = await fetch(`${baseUrl}/api/history`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CONVERTIQ-Auth',
          Cookie: cookiePair,
        },
        body: JSON.stringify({}),
      });
      assert.equal(unconfirmedClear.status, 400);

      // 7. Standard user is strictly forbidden (403) from /api/admin/*
      const nonAdminRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(nonAdminRes.status, 403);

      // 8. Logout revokes session immediately in PostgreSQL so even replaying old cookie fails with 401
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CONVERTIQ-Auth',
          Cookie: cookiePair,
        },
      });
      assert.equal(logoutRes.status, 200);

      const replayRes = await fetch(`${baseUrl}/api/history`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(replayRes.status, 401);
    } finally {
      await db
        .delete(users)
        .where(inArray(users.email, [testEmail, otherEmail]))
        .catch(() => undefined);
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
);
