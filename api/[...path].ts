import express, { type Request, type Response } from 'express';
import { getServerConfig } from '../server/config/env.ts';
import { apiErrorHandler } from '../server/middleware/errorHandler.ts';
import {
  apiCorsMiddleware,
  securityHeadersMiddleware,
} from '../server/middleware/security.ts';
import { createAdminRouter } from '../server/routes/admin.ts';
import { createAuthRouter } from '../server/routes/auth.ts';
import { createHistoryRouter } from '../server/routes/history.ts';
import { createImageToTextRouter } from '../server/routes/imageToText.ts';
import { createTextToVoiceRouter } from '../server/routes/textToVoice.ts';
import { createVoiceToTextRouter } from '../server/routes/voiceToText.ts';
import { isFirebaseAuthVerifierConfigured } from '../server/services/firebaseSession.ts';
import { isPostgresConfigured } from '../src/db/index.ts';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, _res, next) => {
  const requestUrl = req.url || '/';
  if (requestUrl !== '/api' && !requestUrl.startsWith('/api/')) {
    req.url = `/api${requestUrl.startsWith('/') ? '' : '/'}${requestUrl}`;
  }
  next();
});

app.use(securityHeadersMiddleware);
app.use('/api', apiCorsMiddleware);

app.get('/api/health', (_req: Request, res: Response) => {
  const config = getServerConfig();
  res.status(200).json({
    status: 'ok',
    authConfigured: isFirebaseAuthVerifierConfigured(),
    databaseConfigured: isPostgresConfigured(),
    sessionSecretConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
    geminiConfigured: Boolean(config.geminiApiKey),
    models: {
      vision: config.visionModel,
      transcribe: config.transcribeModel,
      tts: config.ttsModel,
    },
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

app.use(apiErrorHandler);

export const config = {
  api: {
    bodyParser: false,
  },
};

export default app;
