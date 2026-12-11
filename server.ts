import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getServerConfig } from './server/config/env.ts';
import { apiErrorHandler } from './server/middleware/errorHandler.ts';
import { apiCorsMiddleware, securityHeadersMiddleware } from './server/middleware/security.ts';
import { createAdminRouter } from './server/routes/admin.ts';
import { createAuthRouter } from './server/routes/auth.ts';
import { createHistoryRouter } from './server/routes/history.ts';
import { createImageToTextRouter } from './server/routes/imageToText.ts';
import { createTextToVoiceRouter } from './server/routes/textToVoice.ts';
import { createVoiceToTextRouter } from './server/routes/voiceToText.ts';
import { isFirebaseAuthVerifierConfigured } from './server/services/firebaseSession.ts';
import { cleanupExpiredFilesAndSessions } from './server/services/postgresStore.ts';
import { isPostgresConfigured } from './src/db/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');

async function startServer() {
  const app = express();
  const config = getServerConfig();

  app.set('trust proxy', true);
  app.use(securityHeadersMiddleware);
  app.use('/api', apiCorsMiddleware);

  app.get('/api/health', (_req, res) => {
    const current = getServerConfig();
    res.json({
      status: 'ok',
      imageToTextConfigured: Boolean(current.geminiApiKey),
      voiceToTextConfigured: Boolean(current.geminiApiKey),
      ttsConfigured: Boolean(current.geminiApiKey),
      models: {
        vision: current.visionModel,
        transcribe: current.transcribeModel,
        tts: current.ttsModel,
      },
      authConfigured: isFirebaseAuthVerifierConfigured(),
      databaseConfigured: isPostgresConfigured(),
    });
  });

  app.use('/api', createAuthRouter());
  app.use('/api', createImageToTextRouter());
  app.use('/api', createVoiceToTextRouter());
  app.use('/api', createTextToVoiceRouter());
  app.use('/api', createHistoryRouter());
  app.use('/api', createAdminRouter());
  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: 'API route not found.',
      code: 'API_NOT_FOUND',
    });
  });
  app.use('/api', apiErrorHandler);

  // Explicit fallback guard: /api routes must never reach SPA static or Vite HTML middleware
  app.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      res.status(404).json({
        success: false,
        error: 'API route not found.',
        code: 'API_NOT_FOUND',
      });
      return;
    }
    next();
  });

  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(DIST_INDEX));

  if (isProduction && fs.existsSync(DIST_INDEX)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(DIST_INDEX);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`CONVERTIQ server listening on http://0.0.0.0:${config.port}`);
  });

  // Periodic background cleanup of expired private storage objects and expired sessions (no startup query)
  if (isPostgresConfigured()) {
    const cleanupTimer = setInterval(() => {
      cleanupExpiredFilesAndSessions().catch((err) => {
        console.warn('[CONVERTIQ Maintenance Cleanup Warning]', err instanceof Error ? err.message : err);
      });
    }, 6 * 60 * 60 * 1000);
    cleanupTimer.unref();
  }
}

startServer().catch((err) => {
  console.error('Failed to start CONVERTIQ server:', err);
  process.exit(1);
});
