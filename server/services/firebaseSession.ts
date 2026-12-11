import crypto from 'node:crypto';
import { adminAuth, firebaseProjectId, isFirebaseConfigured } from '../../src/lib/firebase-admin.ts';

export const SESSION_COOKIE_NAME = 'convertiq_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface ServerSessionUser {
  uid: string;
  sid?: string;
  st?: string;
  email: string;
  name: string;
  emailVerified: boolean;
  provider: string;
  role?: 'user' | 'admin';
  sessionVersion?: number;
  issuedAt: number;
  expiresAt: number;
}

let runtimeFallbackSecret: Buffer | null = null;

export function getSessionSigningKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!runtimeFallbackSecret) {
    runtimeFallbackSecret = crypto.randomBytes(32);
  }
  return runtimeFallbackSecret;
}

export function getFirebaseProjectId(): string | null {
  return firebaseProjectId;
}

export function isFirebaseAuthVerifierConfigured(): boolean {
  return isFirebaseConfigured;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<ServerSessionUser & { picture?: string | null }> {
  if (!adminAuth) {
    throw new Error('Firebase authentication is not configured for this server.');
  }

  const decoded = await adminAuth.verifyIdToken(idToken);
  const nowSec = Math.floor(Date.now() / 1000);

  const email = typeof decoded.email === 'string' ? decoded.email : '';
  const nameFromToken =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email
      ? email.split('@')[0]
      : 'CONVERTIQ User';

  const provider =
    typeof decoded.firebase?.sign_in_provider === 'string'
      ? decoded.firebase.sign_in_provider
      : 'firebase';

  return {
    uid: decoded.uid,
    email,
    name: nameFromToken,
    emailVerified: Boolean(decoded.email_verified),
    provider,
    picture: typeof decoded.picture === 'string' ? decoded.picture : null,
    issuedAt: nowSec,
    expiresAt: nowSec + SESSION_TTL_SECONDS,
  };
}

export function createSessionCookieValue(
  user: Omit<ServerSessionUser, 'issuedAt' | 'expiresAt'>,
  ttlSeconds = SESSION_TTL_SECONDS,
  secretOverride?: Buffer
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: ServerSessionUser = {
    uid: user.uid,
    ...(user.sid ? { sid: user.sid } : {}),
    ...(user.st ? { st: user.st } : {}),
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified,
    provider: user.provider,
    ...(user.role ? { role: user.role } : {}),
    ...(typeof user.sessionVersion === 'number' ? { sessionVersion: user.sessionVersion } : {}),
    issuedAt: nowSec,
    expiresAt: nowSec + ttlSeconds,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const key = secretOverride ?? getSessionSigningKey();
  const signature = crypto
    .createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

export function verifySessionCookieValue(
  cookieValue: string | undefined | null,
  secretOverride?: Buffer
): ServerSessionUser | null {
  if (!cookieValue || typeof cookieValue !== 'string') {
    return null;
  }

  const dotIndex = cookieValue.indexOf('.');
  if (dotIndex <= 0 || dotIndex === cookieValue.length - 1) {
    return null;
  }

  const encodedPayload = cookieValue.slice(0, dotIndex);
  const providedSig = cookieValue.slice(dotIndex + 1);
  if (!/^[A-Za-z0-9\-_]+$/.test(encodedPayload) || !/^[A-Za-z0-9\-_]+$/.test(providedSig)) {
    return null;
  }

  const key = secretOverride ?? getSessionSigningKey();
  const expectedSig = crypto
    .createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const rawJson = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const parsed = JSON.parse(rawJson) as Partial<ServerSessionUser>;
    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.expiresAt <= nowSec) {
      return null;
    }

    return {
      uid: parsed.uid,
      ...(typeof parsed.sid === 'string' ? { sid: parsed.sid } : {}),
      ...(typeof parsed.st === 'string' ? { st: parsed.st } : {}),
      email: parsed.email,
      name: parsed.name,
      emailVerified: Boolean(parsed.emailVerified),
      provider: typeof parsed.provider === 'string' ? parsed.provider : 'firebase',
      ...(parsed.role === 'admin' || parsed.role === 'user' ? { role: parsed.role } : {}),
      ...(typeof parsed.sessionVersion === 'number' ? { sessionVersion: parsed.sessionVersion } : {}),
      issuedAt: typeof parsed.issuedAt === 'number' ? parsed.issuedAt : nowSec,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = pair.slice(0, eqIdx).trim();
    const rawValue = pair.slice(eqIdx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function buildSessionSetCookieHeader(value: string, maxAgeSeconds = SESSION_TTL_SECONDS): string {
  const encoded = encodeURIComponent(value);
  return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function buildClearSessionSetCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}
