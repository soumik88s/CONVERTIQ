import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyCookieCsrfMiddleware } from '../middleware/security.ts';
import {
  buildClearSessionSetCookieHeader,
  buildSessionSetCookieHeader,
  createSessionCookieValue,
  isFirebaseAuthVerifierConfigured,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  verifyFirebaseIdToken,
  verifySessionCookieValue,
  type ServerSessionUser,
} from '../services/firebaseSession.ts';
import {
  validateDisplayName,
  validateEmailAddress,
  validatePasswordStrength,
} from '../services/passwordAuth.ts';
import {
  authenticatePasswordUser,
  changeUserPassword,
  consumeEmailVerificationToken,
  consumePasswordResetToken,
  createEmailVerificationToken,
  createPasswordResetToken,
  createServerSession,
  DatabaseServiceError,
  getUserSubscription,
  getUserUsageSummary,
  listUserSessions,
  registerPasswordUser,
  revokeAllUserSessions,
  revokeSessionById,
  type StoredUserRecord,
  updateUserProfile,
  upsertFirebaseUser,
  validateServerSession,
  verifyPasswordResetToken,
} from '../services/postgresStore.ts';

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
});

// Stricter anti-brute-force rate limit for login and password reset endpoints
const loginBruteForceLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxRequests: 15,
});

export interface AuthenticatedRequest extends Request {
  sessionUser?: ServerSessionUser;
  dbUser?: StoredUserRecord;
}

function formatPublicUser(user: StoredUserRecord) {
  return {
    uid: user.id,
    email: user.email,
    name: user.fullName,
    profileImageUrl: user.profileImageUrl,
    role: user.role,
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerified,
    provider: user.authProvider,
    preferredTheme: user.preferredTheme,
    defaultLanguage: user.defaultLanguage,
    defaultTtsVoice: user.defaultTtsVoice,
  };
}

function extractClientIp(req: Request): string {
  return req.header('x-forwarded-for')?.split(',')[0]?.trim() || req.ip || 'unknown';
}

async function createAndAttachSession(
  req: Request,
  res: Response,
  user: StoredUserRecord
): Promise<ServerSessionUser> {
  const session = await createServerSession({
    userId: user.id,
    userAgent: req.header('user-agent'),
    ipAddress: extractClientIp(req),
  });

  const cookieValue = createSessionCookieValue({
    uid: user.id,
    sid: session.sessionId,
    st: session.rawSessionToken,
    email: user.email,
    name: user.fullName,
    emailVerified: user.emailVerified,
    provider: user.authProvider,
    role: user.role,
    sessionVersion: user.sessionVersion,
  });

  res.setHeader('Set-Cookie', buildSessionSetCookieHeader(cookieValue));

  const parsed = verifySessionCookieValue(cookieValue)!;
  return parsed;
}

function resolveAppOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      return new URL(configured).origin;
    } catch {
      // Fallback to request headers
    }
  }
  const forwardedHost = req.header('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.header('host') || 'localhost:3000';
  const proto = req.header('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol || 'http';
  return `${proto}://${host}`;
}

async function dispatchTransactionalEmail(params: {
  toEmail: string;
  subject: string;
  text: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.EMAIL_FROM?.trim() || 'CONVERTIQ <onboarding@resend.dev>';
  if (!apiKey) {
    return false;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [params.toEmail],
      subject: params.subject,
      text: params.text,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Email delivery failed with HTTP ${response.status}`);
  }
  return true;
}

export async function requireSessionAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookies = parseCookieHeader(req.header('cookie'));
    const cookieSession = verifySessionCookieValue(cookies[SESSION_COOKIE_NAME]);

    if (cookieSession) {
      const dbUser = await validateServerSession({
        userId: cookieSession.uid,
        sessionId: cookieSession.sid,
        rawSessionToken: cookieSession.st,
        cookieSessionVersion: cookieSession.sessionVersion,
      });

      if (!dbUser) {
        res.setHeader('Set-Cookie', buildClearSessionSetCookieHeader());
        res.status(401).json({
          success: false,
          authenticated: false,
          error: 'Your session has expired or been revoked. Please log in again.',
          code: 'SESSION_REVOKED',
        });
        return;
      }

      req.sessionUser = cookieSession;
      req.dbUser = dbUser;
      next();
      return;
    }

    // Fallback: verify Authorization: Bearer <Firebase ID Token> if provided
    const authHeader = req.header('authorization');
    if (authHeader && authHeader.startsWith('Bearer ') && isFirebaseAuthVerifierConfigured()) {
      const idToken = authHeader.slice('Bearer '.length).trim();
      if (idToken) {
        const verified = await verifyFirebaseIdToken(idToken);
        const dbUser = await upsertFirebaseUser({
          firebaseUid: verified.uid,
          email: verified.email,
          fullName: verified.name,
          profileImageUrl: verified.picture,
          emailVerified: verified.emailVerified,
          provider: verified.provider,
        });

        req.sessionUser = {
          ...verified,
          uid: dbUser.id,
          role: dbUser.role,
          sessionVersion: dbUser.sessionVersion,
        };
        req.dbUser = dbUser;
        next();
        return;
      }
    }

    res.status(401).json({
      success: false,
      authenticated: false,
      error: 'Authentication required. Please log in or create an account to use CONVERTIQ tools.',
      code: 'UNAUTHENTICATED',
    });
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      res.status(err.statusCode).json({
        success: false,
        authenticated: false,
        error: err.message,
        code: err.code,
      });
      return;
    }
    res.status(401).json({
      success: false,
      authenticated: false,
      error: 'Authentication required. Please log in or create an account to use CONVERTIQ tools.',
      code: 'UNAUTHENTICATED',
    });
  }
}

export function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.dbUser || req.dbUser.accountStatus !== 'active') {
    res.status(401).json({
      success: false,
      error: 'Authentication required.',
      code: 'UNAUTHENTICATED',
    });
    return;
  }

  if (req.dbUser.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: 'Administrator privileges are required to access this resource.',
      code: 'FORBIDDEN_ADMIN_REQUIRED',
    });
    return;
  }

  next();
}

export function createAuthRouter(): Router {
  const router = Router();

  router.post(
    '/auth/register',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    express.json({ limit: '16kb' }),
    async (req, res) => {
      const body = req.body as {
        name?: unknown;
        email?: unknown;
        password?: unknown;
        confirmPassword?: unknown;
        preferredTheme?: unknown;
      };

      const name = typeof body?.name === 'string' ? body.name : '';
      const email = typeof body?.email === 'string' ? body.email : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const confirmPassword =
        typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';
      const preferredTheme =
        typeof body?.preferredTheme === 'string' ? body.preferredTheme : 'light';

      const nameCheck = validateDisplayName(name);
      if (!nameCheck.valid) {
        res.status(400).json({ success: false, error: nameCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      const emailCheck = validateEmailAddress(email);
      if (!emailCheck.valid) {
        res.status(400).json({ success: false, error: emailCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      const passCheck = validatePasswordStrength(password);
      if (!passCheck.valid) {
        res.status(400).json({ success: false, error: passCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      if (password !== confirmPassword) {
        res.status(400).json({
          success: false,
          error: 'Passwords do not match.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const { user, verificationToken } = await registerPasswordUser({
          name,
          email,
          password,
          preferredTheme,
        });

        await createAndAttachSession(req, res, user);

        // Best-effort verification email if Resend is configured
        const emailConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
        if (emailConfigured && verificationToken) {
          const origin = resolveAppOrigin(req);
          const verifyUrl = `${origin}/verify-email?token=${encodeURIComponent(verificationToken)}`;
          dispatchTransactionalEmail({
            toEmail: user.email,
            subject: 'Verify your CONVERTIQ email address',
            text: `Welcome to CONVERTIQ!\n\nVerify your email address within 24 hours:\n${verifyUrl}\n\nIf you did not create this account, you can safely ignore this email.`,
          }).catch((emailErr) => {
            console.warn('[CONVERTIQ Verification Email Warning]', emailErr instanceof Error ? emailErr.message : emailErr);
          });
        }

        res.status(201).json({
          success: true,
          authenticated: true,
          user: formatPublicUser(user),
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({
            success: false,
            error: err.message,
            code: err.code,
          });
          return;
        }
        console.error('[CONVERTIQ Register Error]', err);
        res.status(500).json({
          success: false,
          error: 'Unable to complete registration. Please try again.',
          code: 'REGISTRATION_FAILED',
        });
      }
    }
  );

  router.post(
    '/auth/login',
    loginBruteForceLimiter,
    verifyCookieCsrfMiddleware,
    express.json({ limit: '16kb' }),
    async (req, res) => {
      const body = req.body as { email?: unknown; password?: unknown };
      const email = typeof body?.email === 'string' ? body.email : '';
      const password = typeof body?.password === 'string' ? body.password : '';

      const emailCheck = validateEmailAddress(email);
      if (!emailCheck.valid) {
        res.status(400).json({ success: false, error: emailCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      if (!password) {
        res.status(400).json({
          success: false,
          error: 'Password is required.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const user = await authenticatePasswordUser({ email, password });
        await createAndAttachSession(req, res, user);

        res.status(200).json({
          success: true,
          authenticated: true,
          user: formatPublicUser(user),
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({
            success: false,
            error: err.message,
            code: err.code,
          });
          return;
        }
        console.error('[CONVERTIQ Login Error]', err);
        res.status(500).json({
          success: false,
          error: 'Unable to complete login. Please try again.',
          code: 'LOGIN_FAILED',
        });
      }
    }
  );

  router.post(
    '/auth/session',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    express.json({ limit: '16kb' }),
    async (req, res) => {
      if (!isFirebaseAuthVerifierConfigured()) {
        res.status(500).json({
          success: false,
          error: 'Firebase authentication is not configured for this server.',
          code: 'AUTH_NOT_CONFIGURED',
        });
        return;
      }

      const body = req.body as { idToken?: unknown } | undefined;
      const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';

      if (!idToken || idToken.length > 8192) {
        res.status(400).json({
          success: false,
          error: 'A valid Firebase ID token is required to establish a session.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const verified = await verifyFirebaseIdToken(idToken);
        const dbUser = await upsertFirebaseUser({
          firebaseUid: verified.uid,
          email: verified.email,
          fullName: verified.name,
          profileImageUrl: verified.picture,
          emailVerified: verified.emailVerified,
          provider: verified.provider,
        });

        await createAndAttachSession(req, res, dbUser);

        res.json({
          success: true,
          authenticated: true,
          user: formatPublicUser(dbUser),
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({
            success: false,
            error: err.message,
            code: err.code,
          });
          return;
        }
        const message = err instanceof Error ? err.message : 'Invalid authentication token.';
        console.error('[CONVERTIQ Auth Session Error]', message);
        res.status(401).json({
          success: false,
          error: 'Authentication token verification failed or token expired.',
          code: 'INVALID_ID_TOKEN',
        });
      }
    }
  );

  router.get('/auth/me', async (req, res) => {
    try {
      const cookies = parseCookieHeader(req.header('cookie'));
      const cookieSession = verifySessionCookieValue(cookies[SESSION_COOKIE_NAME]);

      if (!cookieSession) {
        res.status(200).json({
          success: true,
          authenticated: false,
          user: null,
        });
        return;
      }

      const dbUser = await validateServerSession({
        userId: cookieSession.uid,
        sessionId: cookieSession.sid,
        rawSessionToken: cookieSession.st,
        cookieSessionVersion: cookieSession.sessionVersion,
      });

      if (!dbUser) {
        res.setHeader('Set-Cookie', buildClearSessionSetCookieHeader());
        res.status(200).json({
          success: true,
          authenticated: false,
          user: null,
          code: 'SESSION_REVOKED',
        });
        return;
      }

      res.json({
        success: true,
        authenticated: true,
        user: formatPublicUser(dbUser),
      });
    } catch {
      res.status(200).json({
        success: true,
        authenticated: false,
        user: null,
      });
    }
  });

  router.post(
    '/auth/logout',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    async (req, res) => {
      const cookies = parseCookieHeader(req.header('cookie'));
      const cookieSession = verifySessionCookieValue(cookies[SESSION_COOKIE_NAME]);
      if (cookieSession?.sid) {
        await revokeSessionById(cookieSession.sid, cookieSession.uid).catch(() => undefined);
      }

      res.setHeader('Set-Cookie', buildClearSessionSetCookieHeader());
      res.json({
        success: true,
        authenticated: false,
        loggedOut: true,
      });
    }
  );

  router.post(
    '/auth/forgot-password',
    loginBruteForceLimiter,
    verifyCookieCsrfMiddleware,
    express.json({ limit: '16kb' }),
    async (req, res) => {
      const body = req.body as { email?: unknown };
      const email = typeof body?.email === 'string' ? body.email : '';
      const emailCheck = validateEmailAddress(email);

      if (!emailCheck.valid) {
        res.status(400).json({
          success: false,
          error: emailCheck.error,
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const result = await createPasswordResetToken(email);
        const emailProviderConfigured = Boolean(process.env.RESEND_API_KEY?.trim());

        if (result.created && result.rawToken && result.userEmail && emailProviderConfigured) {
          const origin = resolveAppOrigin(req);
          const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(result.rawToken)}`;
          await dispatchTransactionalEmail({
            toEmail: result.userEmail,
            subject: 'Reset your CONVERTIQ password',
            text: `We received a request to reset your CONVERTIQ password.\n\nOpen this link within 30 minutes to choose a new password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
          });
        }

        res.status(200).json({
          success: true,
          emailDeliveryConfigured: emailProviderConfigured,
          message: emailProviderConfigured
            ? 'If an account matches that email address, a password reset link has been sent to your inbox.'
            : 'Password reset token generated in PostgreSQL. Outbound email delivery requires configuring RESEND_API_KEY and EMAIL_FROM on the server.',
        });
      } catch (err) {
        console.error('[CONVERTIQ Forgot Password Error]', err);
        res.status(500).json({
          success: false,
          error: 'Unable to process password reset request.',
          code: 'RESET_REQUEST_FAILED',
        });
      }
    }
  );

  router.get('/auth/reset-password/verify', authRateLimiter, async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    try {
      const check = await verifyPasswordResetToken(token);
      if (!check.valid) {
        res.status(400).json({
          success: false,
          valid: false,
          error: 'This password reset link is invalid or has expired.',
          code: 'INVALID_RESET_TOKEN',
        });
        return;
      }

      res.status(200).json({
        success: true,
        valid: true,
        email: check.email,
      });
    } catch {
      res.status(400).json({
        success: false,
        valid: false,
        error: 'Unable to validate password reset link.',
        code: 'INVALID_RESET_TOKEN',
      });
    }
  });

  router.post(
    '/auth/reset-password',
    loginBruteForceLimiter,
    verifyCookieCsrfMiddleware,
    express.json({ limit: '16kb' }),
    async (req, res) => {
      const body = req.body as {
        token?: unknown;
        newPassword?: unknown;
        confirmPassword?: unknown;
      };

      const token = typeof body?.token === 'string' ? body.token.trim() : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!token) {
        res.status(400).json({
          success: false,
          error: 'A valid password reset token is required.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const passCheck = validatePasswordStrength(newPassword);
      if (!passCheck.valid) {
        res.status(400).json({ success: false, error: passCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      if (newPassword !== confirmPassword) {
        res.status(400).json({
          success: false,
          error: 'Passwords do not match.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        await consumePasswordResetToken({
          rawToken: token,
          newPassword,
        });

        res.status(200).json({
          success: true,
          message: 'Your password has been updated. You can now log in with your new password.',
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({
            success: false,
            error: err.message,
            code: err.code,
          });
          return;
        }
        console.error('[CONVERTIQ Reset Password Error]', err);
        res.status(500).json({
          success: false,
          error: 'Unable to reset password. Please try again.',
          code: 'RESET_FAILED',
        });
      }
    }
  );

  router.post(
    '/auth/verify-email/request',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    requireSessionAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await createEmailVerificationToken(req.dbUser!.id);
        if (result.alreadyVerified) {
          res.json({
            success: true,
            alreadyVerified: true,
            emailDeliveryConfigured: true,
            message: 'Your email address is already verified.',
          });
          return;
        }

        const emailConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
        if (emailConfigured && result.rawToken) {
          const origin = resolveAppOrigin(req);
          const verifyUrl = `${origin}/verify-email?token=${encodeURIComponent(result.rawToken)}`;
          await dispatchTransactionalEmail({
            toEmail: result.userEmail,
            subject: 'Verify your CONVERTIQ email address',
            text: `Open this link within 24 hours to verify your CONVERTIQ email:\n${verifyUrl}`,
          });
        }

        res.json({
          success: true,
          alreadyVerified: false,
          emailDeliveryConfigured: emailConfigured,
          message: emailConfigured
            ? 'Verification email dispatched. Check your inbox and open the verification link.'
            : 'Verification token created in PostgreSQL. Outbound email delivery requires configuring RESEND_API_KEY and EMAIL_FROM on the server.',
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
          return;
        }
        res.status(500).json({
          success: false,
          error: 'Unable to initiate email verification.',
          code: 'VERIFICATION_REQUEST_FAILED',
        });
      }
    }
  );

  router.post(
    '/auth/verify-email/confirm',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    express.json({ limit: '16kb' }),
    async (req, res) => {
      const body = req.body as { token?: unknown };
      const token = typeof body?.token === 'string' ? body.token.trim() : '';

      if (!token) {
        res.status(400).json({
          success: false,
          error: 'A verification token is required.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const { email } = await consumeEmailVerificationToken(token);
        res.json({
          success: true,
          email,
          message: `Email address ${email} has been verified.`,
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
          return;
        }
        res.status(400).json({
          success: false,
          error: 'Unable to verify email token.',
          code: 'VERIFICATION_FAILED',
        });
      }
    }
  );

  // Protected server-side account endpoints enforcing PostgreSQL session + cookie verification
  router.get('/account/session-status', requireSessionAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const dbUser = req.dbUser!;
    try {
      const [subscription, usageSummary, activeSessions] = await Promise.all([
        getUserSubscription(dbUser.id),
        getUserUsageSummary(dbUser.id),
        listUserSessions(dbUser.id),
      ]);

      res.json({
        success: true,
        protected: true,
        sessionValid: true,
        uid: dbUser.id,
        email: dbUser.email,
        role: dbUser.role,
        accountStatus: dbUser.accountStatus,
        emailVerified: dbUser.emailVerified,
        provider: dbUser.authProvider,
        issuedAt: user.issuedAt,
        expiresAt: user.expiresAt,
        subscription,
        usageSummary,
        activeSessionsCount: activeSessions.length,
        activeSessions,
      });
    } catch (err) {
      if (err instanceof DatabaseServiceError) {
        res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        success: false,
        error: 'Unable to load account session status.',
        code: 'ACCOUNT_STATUS_FAILED',
      });
    }
  });

  router.post(
    '/account/revoke-sessions',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    requireSessionAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const dbUser = req.dbUser!;
        const revokedCount = await revokeAllUserSessions(dbUser.id);
        // Reload user with incremented sessionVersion and issue fresh session for current browser
        const refreshedUser = {
          ...dbUser,
          sessionVersion: dbUser.sessionVersion + 1,
        };
        await createAndAttachSession(req, res, refreshedUser);

        res.json({
          success: true,
          revokedCount,
          message: 'All other active sessions have been revoked.',
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
          return;
        }
        res.status(500).json({
          success: false,
          error: 'Unable to revoke active sessions.',
          code: 'SESSION_REVOKE_FAILED',
        });
      }
    }
  );

  router.patch(
    '/account/profile',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    requireSessionAuth,
    express.json({ limit: '16kb' }),
    async (req: AuthenticatedRequest, res) => {
      const dbUser = req.dbUser!;
      const body = req.body as {
        displayName?: unknown;
        preferredTheme?: unknown;
        defaultLanguage?: unknown;
        defaultTtsVoice?: unknown;
      };

      const displayName = typeof body?.displayName === 'string' ? body.displayName : '';
      const nameCheck = validateDisplayName(displayName);
      if (!nameCheck.valid) {
        res.status(400).json({ success: false, error: nameCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      try {
        const updated = await updateUserProfile({
          userId: dbUser.id,
          displayName,
          preferredTheme:
            typeof body?.preferredTheme === 'string' ? body.preferredTheme : 'light',
          defaultLanguage:
            typeof body?.defaultLanguage === 'string' ? body.defaultLanguage : 'auto',
          defaultTtsVoice:
            typeof body?.defaultTtsVoice === 'string' ? body.defaultTtsVoice : 'Kore',
        });

        res.json({
          success: true,
          user: formatPublicUser(updated),
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
          return;
        }
        res.status(500).json({
          success: false,
          error: 'Unable to update account settings.',
          code: 'PROFILE_UPDATE_FAILED',
        });
      }
    }
  );

  router.post(
    '/account/change-password',
    authRateLimiter,
    verifyCookieCsrfMiddleware,
    requireSessionAuth,
    express.json({ limit: '16kb' }),
    async (req: AuthenticatedRequest, res) => {
      const dbUser = req.dbUser!;
      if (dbUser.authProvider !== 'password') {
        res.status(400).json({
          success: false,
          error: 'Password changes apply only to email/password accounts.',
          code: 'EXTERNAL_PROVIDER_ACCOUNT',
        });
        return;
      }

      const body = req.body as {
        currentPassword?: unknown;
        newPassword?: unknown;
        confirmPassword?: unknown;
      };

      const currentPassword =
        typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

      if (!currentPassword) {
        res.status(400).json({
          success: false,
          error: 'Enter your current password.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const passCheck = validatePasswordStrength(newPassword);
      if (!passCheck.valid) {
        res.status(400).json({ success: false, error: passCheck.error, code: 'VALIDATION_ERROR' });
        return;
      }

      if (newPassword !== confirmPassword) {
        res.status(400).json({
          success: false,
          error: 'Passwords do not match.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const updated = await changeUserPassword({
          userId: dbUser.id,
          currentPassword,
          newPassword,
        });

        await createAndAttachSession(req, res, updated);

        res.json({
          success: true,
          message: 'Your password has been updated securely.',
        });
      } catch (err) {
        if (err instanceof DatabaseServiceError) {
          res.status(err.statusCode).json({ success: false, error: err.message, code: err.code });
          return;
        }
        console.error('[CONVERTIQ Change Password Error]', err);
        res.status(500).json({
          success: false,
          error: 'Unable to update password.',
          code: 'PASSWORD_CHANGE_FAILED',
        });
      }
    }
  );

  return router;
}
