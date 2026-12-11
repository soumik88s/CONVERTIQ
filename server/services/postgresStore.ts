import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, isNull, lte, or, sql } from 'drizzle-orm';
import { db, getPoolMetrics } from '../../src/db/index.ts';
import {
  apiLogs,
  conversions,
  files,
  sessions,
  subscriptions,
  usageLogs,
  users,
  verificationTokens,
  type AccountStatus,
  type ConversionType,
  type SubscriptionPlan,
  type SubscriptionStatus,
  type UserRole,
} from '../../src/db/schema.ts';
import {
  SUPPORTED_TTS_LANGUAGE_CODES,
  VERIFIED_TTS_VOICES,
  type SupportedTtsLanguageCode,
  type VerifiedTtsVoice,
} from '../config/env.ts';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  normalizeEmail,
  verifyDummyPassword,
  verifyPassword,
} from './passwordAuth.ts';
import { SESSION_TTL_SECONDS } from './firebaseSession.ts';
import { deletePrivateObject } from './privateStorage.ts';

const ALLOWED_THEMES = new Set(['light', 'dark']);
const ALLOWED_LANGUAGES = new Set<string>(SUPPORTED_TTS_LANGUAGE_CODES);
const ALLOWED_VOICES = new Set<string>(VERIFIED_TTS_VOICES.map((v) => v.id));

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const EMAIL_VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface StoredUserRecord {
  id: string;
  firebaseUid: string | null;
  fullName: string;
  email: string;
  profileImageUrl: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  authProvider: string;
  preferredTheme: 'light' | 'dark';
  defaultLanguage: SupportedTtsLanguageCode;
  defaultTtsVoice: VerifiedTtsVoice['id'];
  sessionVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export class DatabaseServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DatabaseServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function resolveInitialRoleForEmail(email: string): UserRole {
  const rawAdminList = process.env.ADMIN_EMAILS?.trim() || '';
  if (!rawAdminList) {
    return 'user';
  }
  const normalizedTarget = normalizeEmail(email);
  const adminSet = new Set(
    rawAdminList
      .split(',')
      .map((entry) => normalizeEmail(entry))
      .filter(Boolean)
  );
  return adminSet.has(normalizedTarget) ? 'admin' : 'user';
}

function toStoredUserRecord(row: typeof users.$inferSelect): StoredUserRecord {
  return {
    id: row.id,
    firebaseUid: row.firebaseUid,
    fullName: row.fullName,
    email: row.email,
    profileImageUrl: row.profileImageUrl,
    role: row.role === 'admin' ? 'admin' : 'user',
    accountStatus:
      row.accountStatus === 'suspended' || row.accountStatus === 'disabled'
        ? row.accountStatus
        : 'active',
    emailVerified: Boolean(row.emailVerified),
    authProvider: row.authProvider,
    preferredTheme: row.preferredTheme === 'dark' ? 'dark' : 'light',
    defaultLanguage: ALLOWED_LANGUAGES.has(row.defaultLanguage)
      ? (row.defaultLanguage as SupportedTtsLanguageCode)
      : 'auto',
    defaultTtsVoice: ALLOWED_VOICES.has(row.defaultTtsVoice)
      ? (row.defaultTtsVoice as VerifiedTtsVoice['id'])
      : 'Kore',
    sessionVersion: row.sessionVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function hashIpAddress(ip: string | undefined): string | null {
  if (!ip) return null;
  return crypto.createHash('sha256').update(ip.trim()).digest('hex').slice(0, 32);
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const msg = err instanceof Error ? err.message : '';
  return code === '23505' || msg.includes('duplicate key value');
}

function wrapDatabaseError(contextMessage: string, err: unknown): never {
  if (err instanceof DatabaseServiceError) {
    throw err;
  }
  console.error(`[CONVERTIQ DB Error] ${contextMessage}:`, err instanceof Error ? err.message : err);
  throw new DatabaseServiceError(
    500,
    'DATABASE_ERROR',
    'A database operation failed. Please try again later.',
    { cause: err }
  );
}

export async function registerPasswordUser(params: {
  name: string;
  email: string;
  password: string;
  preferredTheme?: string;
}): Promise<{ user: StoredUserRecord; verificationToken: string }> {
  const cleanEmail = normalizeEmail(params.email);
  const cleanName = params.name.trim().slice(0, 100);
  const safeTheme =
    params.preferredTheme && ALLOWED_THEMES.has(params.preferredTheme)
      ? params.preferredTheme
      : 'light';
  const passwordHash = await hashPassword(params.password);
  const role = resolveInitialRoleForEmail(cleanEmail);
  const { rawToken, tokenHash } = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TOKEN_TTL_MS);

  try {
    const created = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);

      if (existing.length > 0) {
        throw new DatabaseServiceError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'An account with this email address already exists. Please log in or reset your password.'
        );
      }

      const [insertedUser] = await tx
        .insert(users)
        .values({
          fullName: cleanName,
          email: cleanEmail,
          passwordHash,
          role,
          accountStatus: 'active',
          emailVerified: false,
          authProvider: 'password',
          preferredTheme: safeTheme,
          defaultLanguage: 'auto',
          defaultTtsVoice: 'Kore',
          sessionVersion: 1,
        })
        .returning();

      await tx.insert(subscriptions).values({
        userId: insertedUser.id,
        planName: 'free',
        subscriptionStatus: 'active',
      });

      await tx.insert(verificationTokens).values({
        userId: insertedUser.id,
        tokenType: 'email_verification',
        tokenHash,
        expiresAt,
      });

      return insertedUser;
    });

    return {
      user: toStoredUserRecord(created),
      verificationToken: rawToken,
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new DatabaseServiceError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email address already exists. Please log in or reset your password.',
        { cause: err }
      );
    }
    return wrapDatabaseError('registerPasswordUser', err);
  }
}

export async function authenticatePasswordUser(params: {
  email: string;
  password: string;
}): Promise<StoredUserRecord> {
  const cleanEmail = normalizeEmail(params.email);

  try {
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!row || !row.passwordHash) {
      await verifyDummyPassword(params.password);
      throw new DatabaseServiceError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email address or password. Check your credentials and try again.'
      );
    }

    const valid = await verifyPassword(params.password, row.passwordHash);
    if (!valid) {
      throw new DatabaseServiceError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email address or password. Check your credentials and try again.'
      );
    }

    if (row.accountStatus !== 'active') {
      throw new DatabaseServiceError(
        403,
        'ACCOUNT_INACTIVE',
        `Your account is currently ${row.accountStatus}. Contact support for assistance.`
      );
    }

    // Upgrade role if email is listed in ADMIN_EMAILS
    const expectedAdminRole = resolveInitialRoleForEmail(row.email);
    if (expectedAdminRole === 'admin' && row.role !== 'admin') {
      const [promoted] = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, row.id))
        .returning();
      return toStoredUserRecord(promoted);
    }

    return toStoredUserRecord(row);
  } catch (err) {
    return wrapDatabaseError('authenticatePasswordUser', err);
  }
}

export async function upsertFirebaseUser(params: {
  firebaseUid: string;
  email: string;
  fullName: string;
  profileImageUrl?: string | null;
  emailVerified: boolean;
  provider: string;
}): Promise<StoredUserRecord> {
  const cleanEmail = normalizeEmail(params.email);
  const cleanName = params.fullName.trim().slice(0, 100) || 'CONVERTIQ User';
  const expectedAdminRole = cleanEmail ? resolveInitialRoleForEmail(cleanEmail) : 'user';

  try {
    const userRow = await db.transaction(async (tx) => {
      const [byFirebase] = await tx
        .select()
        .from(users)
        .where(eq(users.firebaseUid, params.firebaseUid))
        .limit(1);

      if (byFirebase) {
        if (byFirebase.accountStatus !== 'active') {
          throw new DatabaseServiceError(
            403,
            'ACCOUNT_INACTIVE',
            `Your account is currently ${byFirebase.accountStatus}.`
          );
        }

        const [updated] = await tx
          .update(users)
          .set({
            email: cleanEmail || byFirebase.email,
            fullName: cleanName || byFirebase.fullName,
            profileImageUrl: params.profileImageUrl ?? byFirebase.profileImageUrl,
            emailVerified: params.emailVerified || byFirebase.emailVerified,
            role: expectedAdminRole === 'admin' ? 'admin' : byFirebase.role,
            updatedAt: new Date(),
          })
          .where(eq(users.id, byFirebase.id))
          .returning();
        return updated;
      }

      if (cleanEmail) {
        const [byEmail] = await tx
          .select()
          .from(users)
          .where(eq(users.email, cleanEmail))
          .limit(1);

        if (byEmail) {
          if (byEmail.accountStatus !== 'active') {
            throw new DatabaseServiceError(
              403,
              'ACCOUNT_INACTIVE',
              `Your account is currently ${byEmail.accountStatus}.`
            );
          }

          const [linked] = await tx
            .update(users)
            .set({
              firebaseUid: params.firebaseUid,
              profileImageUrl: params.profileImageUrl ?? byEmail.profileImageUrl,
              emailVerified: params.emailVerified || byEmail.emailVerified,
              role: expectedAdminRole === 'admin' ? 'admin' : byEmail.role,
              updatedAt: new Date(),
            })
            .where(eq(users.id, byEmail.id))
            .returning();
          return linked;
        }
      }

      const [inserted] = await tx
        .insert(users)
        .values({
          firebaseUid: params.firebaseUid,
          fullName: cleanName,
          email: cleanEmail || `${params.firebaseUid}@firebase.local`,
          profileImageUrl: params.profileImageUrl ?? null,
          role: expectedAdminRole,
          accountStatus: 'active',
          emailVerified: params.emailVerified,
          authProvider: params.provider || 'google.com',
          preferredTheme: 'light',
          defaultLanguage: 'auto',
          defaultTtsVoice: 'Kore',
          sessionVersion: 1,
        })
        .onConflictDoUpdate({
          target: users.firebaseUid,
          set: {
            email: cleanEmail || undefined,
            fullName: cleanName,
            emailVerified: params.emailVerified,
            updatedAt: new Date(),
          },
        })
        .returning();

      const existingSub = await tx
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(eq(subscriptions.userId, inserted.id))
        .limit(1);

      if (existingSub.length === 0) {
        await tx.insert(subscriptions).values({
          userId: inserted.id,
          planName: 'free',
          subscriptionStatus: 'active',
        });
      }

      return inserted;
    });

    return toStoredUserRecord(userRow);
  } catch (err) {
    return wrapDatabaseError('upsertFirebaseUser', err);
  }
}

export async function createServerSession(params: {
  userId: string;
  userAgent?: string;
  ipAddress?: string;
  ttlSeconds?: number;
}): Promise<{ sessionId: string; rawSessionToken: string; expiresAt: Date }> {
  const { rawToken, tokenHash } = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? SESSION_TTL_SECONDS) * 1000);

  try {
    const [created] = await db
      .insert(sessions)
      .values({
        userId: params.userId,
        tokenHash,
        userAgent: params.userAgent?.slice(0, 255) || null,
        ipAddressHash: hashIpAddress(params.ipAddress),
        expiresAt,
      })
      .returning({ id: sessions.id, expiresAt: sessions.expiresAt });

    return {
      sessionId: created.id,
      rawSessionToken: rawToken,
      expiresAt: created.expiresAt,
    };
  } catch (err) {
    return wrapDatabaseError('createServerSession', err);
  }
}

export async function validateServerSession(params: {
  userId: string;
  sessionId?: string;
  rawSessionToken?: string;
  cookieSessionVersion?: number;
}): Promise<StoredUserRecord | null> {
  try {
    if (!params.sessionId || !params.rawSessionToken) {
      return null;
    }

    const tokenHash = hashOpaqueToken(params.rawSessionToken);
    const now = new Date();

    const [row] = await db
      .select({
        session: sessions,
        user: users,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.id, params.sessionId),
          eq(sessions.userId, params.userId),
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt)
        )
      )
      .limit(1);

    if (!row) {
      return null;
    }

    if (row.session.expiresAt <= now) {
      return null;
    }

    if (row.user.accountStatus !== 'active') {
      return null;
    }

    if (
      typeof params.cookieSessionVersion === 'number' &&
      row.user.sessionVersion !== params.cookieSessionVersion
    ) {
      return null;
    }

    // Throttled touch (at most once every 5 minutes)
    if (now.getTime() - row.session.lastSeenAt.getTime() > 5 * 60 * 1000) {
      await db
        .update(sessions)
        .set({ lastSeenAt: now })
        .where(eq(sessions.id, row.session.id))
        .catch(() => undefined);
    }

    return toStoredUserRecord(row.user);
  } catch (err) {
    return wrapDatabaseError('validateServerSession', err);
  }
}

export async function revokeSessionById(sessionId: string, userId?: string): Promise<void> {
  try {
    const condition = userId
      ? and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt))
      : and(eq(sessions.id, sessionId), isNull(sessions.revokedAt));

    await db.update(sessions).set({ revokedAt: new Date() }).where(condition);
  } catch (err) {
    wrapDatabaseError('revokeSessionById', err);
  }
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  try {
    const updated = await db.transaction(async (tx) => {
      const revoked = await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
        .returning({ id: sessions.id });

      await tx
        .update(users)
        .set({
          sessionVersion: sql`${users.sessionVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      return revoked.length;
    });
    return updated;
  } catch (err) {
    return wrapDatabaseError('revokeAllUserSessions', err);
  }
}

export async function listUserSessions(userId: string) {
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: sessions.id,
        userAgent: sessions.userAgent,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
        createdAt: sessions.createdAt,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          gte(sessions.expiresAt, now)
        )
      )
      .orderBy(desc(sessions.lastSeenAt))
      .limit(20);
    return rows;
  } catch (err) {
    return wrapDatabaseError('listUserSessions', err);
  }
}

export async function getUserById(userId: string): Promise<StoredUserRecord | null> {
  try {
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ? toStoredUserRecord(row) : null;
  } catch (err) {
    return wrapDatabaseError('getUserById', err);
  }
}

export async function getUserSubscription(userId: string): Promise<{
  planName: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  startDate: Date;
  expirationDate: Date | null;
} | null> {
  try {
    const [sub] = await db
      .select({
        planName: subscriptions.planName,
        subscriptionStatus: subscriptions.subscriptionStatus,
        startDate: subscriptions.startDate,
        expirationDate: subscriptions.expirationDate,
      })
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    return sub ?? null;
  } catch (err) {
    return wrapDatabaseError('getUserSubscription', err);
  }
}

export async function updateUserProfile(params: {
  userId: string;
  displayName: string;
  preferredTheme: string;
  defaultLanguage: string;
  defaultTtsVoice: string;
}): Promise<StoredUserRecord> {
  try {
    const existing = await getUserById(params.userId);
    if (!existing) {
      throw new DatabaseServiceError(404, 'USER_NOT_FOUND', 'Account could not be found.');
    }

    const cleanName = params.displayName.trim().slice(0, 100);
    const safeTheme = ALLOWED_THEMES.has(params.preferredTheme)
      ? params.preferredTheme
      : existing.preferredTheme;
    const safeLang = ALLOWED_LANGUAGES.has(params.defaultLanguage)
      ? params.defaultLanguage
      : existing.defaultLanguage;
    const safeVoice = ALLOWED_VOICES.has(params.defaultTtsVoice)
      ? params.defaultTtsVoice
      : existing.defaultTtsVoice;

    const [updated] = await db
      .update(users)
      .set({
        fullName: cleanName,
        preferredTheme: safeTheme,
        defaultLanguage: safeLang,
        defaultTtsVoice: safeVoice,
        updatedAt: new Date(),
      })
      .where(eq(users.id, params.userId))
      .returning();

    return toStoredUserRecord(updated);
  } catch (err) {
    return wrapDatabaseError('updateUserProfile', err);
  }
}

export async function changeUserPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<StoredUserRecord> {
  try {
    const [row] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!row || !row.passwordHash) {
      throw new DatabaseServiceError(
        400,
        'EXTERNAL_PROVIDER_ACCOUNT',
        'Password changes apply only to email/password accounts.'
      );
    }

    const currentValid = await verifyPassword(params.currentPassword, row.passwordHash);
    if (!currentValid) {
      throw new DatabaseServiceError(
        401,
        'INVALID_CURRENT_PASSWORD',
        'Current password is incorrect.'
      );
    }

    const nextHash = await hashPassword(params.newPassword);
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [u] = await tx
        .update(users)
        .set({
          passwordHash: nextHash,
          sessionVersion: sql`${users.sessionVersion} + 1`,
          updatedAt: now,
        })
        .where(eq(users.id, params.userId))
        .returning();

      await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, params.userId), isNull(sessions.revokedAt)));

      return u;
    });

    return toStoredUserRecord(updated);
  } catch (err) {
    return wrapDatabaseError('changeUserPassword', err);
  }
}

export async function createPasswordResetToken(email: string): Promise<{
  created: boolean;
  rawToken?: string;
  userEmail?: string;
  expiresAt?: Date;
}> {
  const cleanEmail = normalizeEmail(email);

  try {
    const [user] = await db
      .select({ id: users.id, email: users.email, authProvider: users.authProvider, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (!user || !user.passwordHash) {
      return { created: false };
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);
    const { rawToken, tokenHash } = generateOpaqueToken();

    await db.transaction(async (tx) => {
      await tx
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(verificationTokens.userId, user.id),
            eq(verificationTokens.tokenType, 'password_reset'),
            isNull(verificationTokens.usedAt)
          )
        );

      await tx.insert(verificationTokens).values({
        userId: user.id,
        tokenType: 'password_reset',
        tokenHash,
        expiresAt,
      });
    });

    return {
      created: true,
      rawToken,
      userEmail: user.email,
      expiresAt,
    };
  } catch (err) {
    return wrapDatabaseError('createPasswordResetToken', err);
  }
}

export async function verifyPasswordResetToken(
  rawToken: string
): Promise<{ valid: true; email: string } | { valid: false }> {
  const trimmed = rawToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) {
    return { valid: false };
  }

  try {
    const tokenHash = hashOpaqueToken(trimmed);
    const now = new Date();

    const [row] = await db
      .select({
        id: verificationTokens.id,
        usedAt: verificationTokens.usedAt,
        expiresAt: verificationTokens.expiresAt,
        email: users.email,
      })
      .from(verificationTokens)
      .innerJoin(users, eq(verificationTokens.userId, users.id))
      .where(
        and(
          eq(verificationTokens.tokenHash, tokenHash),
          eq(verificationTokens.tokenType, 'password_reset')
        )
      )
      .limit(1);

    if (!row || row.usedAt !== null || row.expiresAt <= now) {
      return { valid: false };
    }

    return { valid: true, email: row.email };
  } catch (err) {
    return wrapDatabaseError('verifyPasswordResetToken', err);
  }
}

export async function consumePasswordResetToken(params: {
  rawToken: string;
  newPassword: string;
}): Promise<{ email: string }> {
  const trimmed = params.rawToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) {
    throw new DatabaseServiceError(
      400,
      'INVALID_RESET_TOKEN',
      'This password reset link is invalid or malformed.'
    );
  }

  const tokenHash = hashOpaqueToken(trimmed);
  const nextHash = await hashPassword(params.newPassword);
  const now = new Date();

  try {
    const email = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: verificationTokens.id,
          userId: verificationTokens.userId,
          usedAt: verificationTokens.usedAt,
          expiresAt: verificationTokens.expiresAt,
          email: users.email,
        })
        .from(verificationTokens)
        .innerJoin(users, eq(verificationTokens.userId, users.id))
        .where(
          and(
            eq(verificationTokens.tokenHash, tokenHash),
            eq(verificationTokens.tokenType, 'password_reset')
          )
        )
        .limit(1);

      if (!row || row.usedAt !== null || row.expiresAt <= now) {
        throw new DatabaseServiceError(
          400,
          'EXPIRED_OR_INVALID_RESET_TOKEN',
          'This password reset link is invalid or has expired. Request a new password reset.'
        );
      }

      const consumed = await tx
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(and(eq(verificationTokens.id, row.id), isNull(verificationTokens.usedAt)))
        .returning({ id: verificationTokens.id });

      if (consumed.length !== 1) {
        throw new DatabaseServiceError(
          400,
          'EXPIRED_OR_INVALID_RESET_TOKEN',
          'This password reset link has already been used.'
        );
      }

      await tx
        .update(users)
        .set({
          passwordHash: nextHash,
          sessionVersion: sql`${users.sessionVersion} + 1`,
          updatedAt: now,
        })
        .where(eq(users.id, row.userId));

      await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, row.userId), isNull(sessions.revokedAt)));

      return row.email;
    });

    return { email };
  } catch (err) {
    return wrapDatabaseError('consumePasswordResetToken', err);
  }
}

export async function createEmailVerificationToken(userId: string): Promise<{
  rawToken: string;
  userEmail: string;
  alreadyVerified: boolean;
}> {
  try {
    const [user] = await db
      .select({ id: users.id, email: users.email, emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      throw new DatabaseServiceError(404, 'USER_NOT_FOUND', 'Account could not be found.');
    }

    if (user.emailVerified) {
      return { rawToken: '', userEmail: user.email, alreadyVerified: true };
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_VERIFY_TOKEN_TTL_MS);
    const { rawToken, tokenHash } = generateOpaqueToken();

    await db.transaction(async (tx) => {
      await tx
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(verificationTokens.userId, user.id),
            eq(verificationTokens.tokenType, 'email_verification'),
            isNull(verificationTokens.usedAt)
          )
        );

      await tx.insert(verificationTokens).values({
        userId: user.id,
        tokenType: 'email_verification',
        tokenHash,
        expiresAt,
      });
    });

    return { rawToken, userEmail: user.email, alreadyVerified: false };
  } catch (err) {
    return wrapDatabaseError('createEmailVerificationToken', err);
  }
}

export async function consumeEmailVerificationToken(rawToken: string): Promise<{ email: string }> {
  const trimmed = rawToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) {
    throw new DatabaseServiceError(
      400,
      'INVALID_VERIFICATION_TOKEN',
      'This email verification link is invalid or malformed.'
    );
  }

  const tokenHash = hashOpaqueToken(trimmed);
  const now = new Date();

  try {
    const email = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: verificationTokens.id,
          userId: verificationTokens.userId,
          usedAt: verificationTokens.usedAt,
          expiresAt: verificationTokens.expiresAt,
          email: users.email,
        })
        .from(verificationTokens)
        .innerJoin(users, eq(verificationTokens.userId, users.id))
        .where(
          and(
            eq(verificationTokens.tokenHash, tokenHash),
            eq(verificationTokens.tokenType, 'email_verification')
          )
        )
        .limit(1);

      if (!row || row.usedAt !== null || row.expiresAt <= now) {
        throw new DatabaseServiceError(
          400,
          'EXPIRED_VERIFICATION_TOKEN',
          'This verification link is invalid or has expired. Request a new verification email.'
        );
      }

      await tx
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(eq(verificationTokens.id, row.id));

      await tx
        .update(users)
        .set({ emailVerified: true, updatedAt: now })
        .where(eq(users.id, row.userId));

      return row.email;
    });

    return { email };
  } catch (err) {
    return wrapDatabaseError('consumeEmailVerificationToken', err);
  }
}

export interface PersistFileMetadataInput {
  id: string;
  originalFilename: string;
  fileType: string;
  fileSize: number;
  storageBucket: string;
  privateStorageKey: string;
  fileRole: 'input' | 'output';
  expiresAt: Date;
}

export async function recordConversionSuccess(params: {
  userId: string;
  conversionType: ConversionType;
  originalFilename: string | null;
  inputMetadata: Record<string, unknown>;
  outputMetadata: Record<string, unknown>;
  searchText: string;
  processingDurationMs: number;
  usageUnits: number;
  apiEndpoint: string;
  safeDiagnostics?: Record<string, unknown>;
  fileRecords?: PersistFileMetadataInput[];
}): Promise<{ conversionId: string }> {
  try {
    const result = await db.transaction(async (tx) => {
      const [conversion] = await tx
        .insert(conversions)
        .values({
          userId: params.userId,
          conversionType: params.conversionType,
          originalFilename: params.originalFilename,
          inputMetadata: params.inputMetadata,
          outputMetadata: params.outputMetadata,
          searchText: params.searchText.slice(0, 12000),
          processingStatus: 'completed',
          processingDurationMs: Math.max(0, Math.round(params.processingDurationMs)),
        })
        .returning({ id: conversions.id });

      if (params.fileRecords && params.fileRecords.length > 0) {
        await tx.insert(files).values(
          params.fileRecords.map((f) => ({
            id: f.id,
            userId: params.userId,
            conversionId: conversion.id,
            originalFilename: f.originalFilename,
            fileType: f.fileType,
            fileSize: f.fileSize,
            storageBucket: f.storageBucket,
            privateStorageKey: f.privateStorageKey,
            fileRole: f.fileRole,
            expiresAt: f.expiresAt,
          }))
        );
      }

      await tx.insert(usageLogs).values({
        userId: params.userId,
        conversionId: conversion.id,
        conversionType: params.conversionType,
        usageUnits: Math.max(1, Math.round(params.usageUnits)),
        requestStatus: 'success',
      });

      await tx.insert(apiLogs).values({
        conversionId: conversion.id,
        userId: params.userId,
        apiEndpoint: params.apiEndpoint,
        httpStatus: 200,
        errorCode: null,
        safeDiagnostics: params.safeDiagnostics ?? {},
      });

      return conversion.id;
    });

    return { conversionId: result };
  } catch (err) {
    return wrapDatabaseError('recordConversionSuccess', err);
  }
}

export async function recordConversionFailure(params: {
  userId: string;
  conversionType: ConversionType;
  originalFilename: string | null;
  inputMetadata: Record<string, unknown>;
  errorCode: string;
  errorDetails: string;
  processingDurationMs: number;
  apiEndpoint: string;
  httpStatus: number;
  safeDiagnostics?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [conversion] = await tx
        .insert(conversions)
        .values({
          userId: params.userId,
          conversionType: params.conversionType,
          originalFilename: params.originalFilename,
          inputMetadata: params.inputMetadata,
          outputMetadata: {},
          searchText: params.originalFilename || '',
          processingStatus: 'failed',
          errorDetails: params.errorDetails.slice(0, 500),
          processingDurationMs: Math.max(0, Math.round(params.processingDurationMs)),
        })
        .returning({ id: conversions.id });

      await tx.insert(usageLogs).values({
        userId: params.userId,
        conversionId: conversion.id,
        conversionType: params.conversionType,
        usageUnits: 0,
        requestStatus: 'failed',
      });

      await tx.insert(apiLogs).values({
        conversionId: conversion.id,
        userId: params.userId,
        apiEndpoint: params.apiEndpoint,
        httpStatus: params.httpStatus,
        errorCode: params.errorCode,
        safeDiagnostics: params.safeDiagnostics ?? {},
      });
    });
  } catch (err) {
    // Log internally without crashing the upstream error response
    console.error('[CONVERTIQ DB Error] recordConversionFailure:', err instanceof Error ? err.message : err);
  }
}

export interface HistoryQueryOptions {
  userId: string;
  type?: ConversionType | 'all';
  search?: string;
  sort?: 'newest' | 'oldest';
  page: number;
  pageSize: number;
}

export async function listUserConversions(opts: HistoryQueryOptions) {
  try {
    const conditions = [eq(conversions.userId, opts.userId)];

    if (opts.type && opts.type !== 'all') {
      conditions.push(eq(conversions.conversionType, opts.type));
    }

    const q = opts.search?.trim();
    if (q) {
      const pattern = `%${q}%`;
      const searchCond = or(
        ilike(conversions.searchText, pattern),
        ilike(conversions.originalFilename, pattern)
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const whereClause = and(...conditions);
    const offset = (opts.page - 1) * opts.pageSize;
    const orderExpr = opts.sort === 'oldest' ? asc(conversions.createdAt) : desc(conversions.createdAt);

    const [countRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(conversions)
      .where(whereClause);

    const items = await db
      .select()
      .from(conversions)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(opts.pageSize)
      .offset(offset);

    const conversionIds = items.map((item) => item.id);
    const fileRows =
      conversionIds.length > 0
        ? await db
            .select()
            .from(files)
            .where(
              and(
                eq(files.userId, opts.userId),
                sql`${files.conversionId} IN (${sql.join(
                  conversionIds.map((id) => sql`${id}`),
                  sql`, `
                )})`
              )
            )
        : [];

    const filesByConversion = new Map<string, (typeof fileRows)[number][]>();
    for (const f of fileRows) {
      if (!f.conversionId) continue;
      const list = filesByConversion.get(f.conversionId) ?? [];
      list.push(f);
      filesByConversion.set(f.conversionId, list);
    }

    return {
      total: countRow?.total ?? 0,
      items: items.map((item) => ({
        ...item,
        files: filesByConversion.get(item.id) ?? [],
      })),
    };
  } catch (err) {
    return wrapDatabaseError('listUserConversions', err);
  }
}

export async function deleteUserConversion(userId: string, conversionId: string): Promise<{
  deleted: boolean;
  storageKeys: string[];
}> {
  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: conversions.id })
        .from(conversions)
        .where(and(eq(conversions.id, conversionId), eq(conversions.userId, userId)))
        .limit(1);

      if (!existing) {
        return { deleted: false, storageKeys: [] as string[] };
      }

      const ownedFiles = await tx
        .select({ privateStorageKey: files.privateStorageKey })
        .from(files)
        .where(and(eq(files.conversionId, conversionId), eq(files.userId, userId)));

      await tx
        .delete(conversions)
        .where(and(eq(conversions.id, conversionId), eq(conversions.userId, userId)));

      return {
        deleted: true,
        storageKeys: ownedFiles.map((f) => f.privateStorageKey),
      };
    });

    await Promise.allSettled(result.storageKeys.map((key) => deletePrivateObject(key)));
    return result;
  } catch (err) {
    return wrapDatabaseError('deleteUserConversion', err);
  }
}

export async function deleteAllUserConversions(userId: string): Promise<{
  deletedCount: number;
  storageKeys: string[];
}> {
  try {
    const result = await db.transaction(async (tx) => {
      const ownedFiles = await tx
        .select({ privateStorageKey: files.privateStorageKey })
        .from(files)
        .where(eq(files.userId, userId));

      const deletedRows = await tx
        .delete(conversions)
        .where(eq(conversions.userId, userId))
        .returning({ id: conversions.id });

      return {
        deletedCount: deletedRows.length,
        storageKeys: ownedFiles.map((f) => f.privateStorageKey),
      };
    });

    await Promise.allSettled(result.storageKeys.map((key) => deletePrivateObject(key)));
    return result;
  } catch (err) {
    return wrapDatabaseError('deleteAllUserConversions', err);
  }
}

export async function getOwnedFileById(userId: string, fileId: string) {
  try {
    const [row] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, fileId), eq(files.userId, userId)))
      .limit(1);
    return row ?? null;
  } catch (err) {
    return wrapDatabaseError('getOwnedFileById', err);
  }
}

export async function cleanupExpiredFilesAndSessions(): Promise<{
  removedFiles: number;
  removedSessions: number;
  removedTokens: number;
}> {
  const now = new Date();
  try {
    const expiredFiles = await db
      .select({ id: files.id, privateStorageKey: files.privateStorageKey })
      .from(files)
      .where(lte(files.expiresAt, now))
      .limit(500);

    await Promise.allSettled(expiredFiles.map((f) => deletePrivateObject(f.privateStorageKey)));

    const [deletedFiles, deletedSessions, deletedTokens] = await db.transaction(async (tx) => {
      const df =
        expiredFiles.length > 0
          ? await tx
              .delete(files)
              .where(
                sql`${files.id} IN (${sql.join(
                  expiredFiles.map((f) => sql`${f.id}`),
                  sql`, `
                )})`
              )
              .returning({ id: files.id })
          : [];

      const ds = await tx
        .delete(sessions)
        .where(lte(sessions.expiresAt, now))
        .returning({ id: sessions.id });

      const dt = await tx
        .delete(verificationTokens)
        .where(lte(verificationTokens.expiresAt, now))
        .returning({ id: verificationTokens.id });

      return [df.length, ds.length, dt.length] as const;
    });

    return {
      removedFiles: deletedFiles,
      removedSessions: deletedSessions,
      removedTokens: deletedTokens,
    };
  } catch (err) {
    return wrapDatabaseError('cleanupExpiredFilesAndSessions', err);
  }
}

export async function getUserUsageSummary(userId: string) {
  try {
    const [stats] = await db
      .select({
        totalConversions: sql<number>`count(*)::int`,
        completedConversions: sql<number>`count(*) filter (where ${conversions.processingStatus} = 'completed')::int`,
        failedConversions: sql<number>`count(*) filter (where ${conversions.processingStatus} = 'failed')::int`,
        imageCount: sql<number>`count(*) filter (where ${conversions.conversionType} = 'image_to_text')::int`,
        voiceCount: sql<number>`count(*) filter (where ${conversions.conversionType} = 'voice_to_text')::int`,
        ttsCount: sql<number>`count(*) filter (where ${conversions.conversionType} = 'text_to_voice')::int`,
      })
      .from(conversions)
      .where(eq(conversions.userId, userId));

    const [storage] = await db
      .select({
        fileCount: sql<number>`count(*)::int`,
        totalBytes: sql<number>`coalesce(sum(${files.fileSize}), 0)::bigint`,
      })
      .from(files)
      .where(eq(files.userId, userId));

    return {
      totalConversions: stats?.totalConversions ?? 0,
      completedConversions: stats?.completedConversions ?? 0,
      failedConversions: stats?.failedConversions ?? 0,
      byType: {
        image_to_text: stats?.imageCount ?? 0,
        voice_to_text: stats?.voiceCount ?? 0,
        text_to_voice: stats?.ttsCount ?? 0,
      },
      storedFilesCount: storage?.fileCount ?? 0,
      storedFilesBytes: Number(storage?.totalBytes ?? 0),
    };
  } catch (err) {
    return wrapDatabaseError('getUserUsageSummary', err);
  }
}

export async function getAdminOverview(params: {
  page: number;
  pageSize: number;
  search?: string;
  statusFilter?: AccountStatus | 'all';
}) {
  try {
    const startTime = Date.now();
    const [userTotals] = await db
      .select({
        totalUsers: sql<number>`count(*)::int`,
        activeUsers: sql<number>`count(*) filter (where ${users.accountStatus} = 'active')::int`,
        suspendedUsers: sql<number>`count(*) filter (where ${users.accountStatus} = 'suspended')::int`,
        disabledUsers: sql<number>`count(*) filter (where ${users.accountStatus} = 'disabled')::int`,
        adminUsers: sql<number>`count(*) filter (where ${users.role} = 'admin')::int`,
      })
      .from(users);

    const [convTotals] = await db
      .select({
        totalConversions: sql<number>`count(*)::int`,
        completedConversions: sql<number>`count(*) filter (where ${conversions.processingStatus} = 'completed')::int`,
        failedConversions: sql<number>`count(*) filter (where ${conversions.processingStatus} = 'failed')::int`,
        imageCount: sql<number>`count(*) filter (where ${conversions.conversionType} = 'image_to_text')::int`,
        voiceCount: sql<number>`count(*) filter (where ${conversions.conversionType} = 'voice_to_text')::int`,
        ttsCount: sql<number>`count(*) filter (where ${conversions.conversionType} = 'text_to_voice')::int`,
        avgDurationMs: sql<number>`coalesce(round(avg(${conversions.processingDurationMs})), 0)::int`,
      })
      .from(conversions);

    const [usageTotals] = await db
      .select({
        totalUnits: sql<number>`coalesce(sum(${usageLogs.usageUnits}), 0)::bigint`,
      })
      .from(usageLogs);

    const [fileTotals] = await db
      .select({
        totalFiles: sql<number>`count(*)::int`,
        totalBytes: sql<number>`coalesce(sum(${files.fileSize}), 0)::bigint`,
      })
      .from(files);

    const [activeSessionsRow] = await db
      .select({
        activeSessions: sql<number>`count(*)::int`,
      })
      .from(sessions)
      .where(and(isNull(sessions.revokedAt), gte(sessions.expiresAt, new Date())));

    const userConditions = [];
    if (params.statusFilter && params.statusFilter !== 'all') {
      userConditions.push(eq(users.accountStatus, params.statusFilter));
    }
    const q = params.search?.trim();
    if (q) {
      const pattern = `%${q}%`;
      const cond = or(ilike(users.fullName, pattern), ilike(users.email, pattern));
      if (cond) userConditions.push(cond);
    }

    const userWhere = userConditions.length > 0 ? and(...userConditions) : undefined;

    const [filteredCountRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .where(userWhere);

    const userRows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        role: users.role,
        accountStatus: users.accountStatus,
        emailVerified: users.emailVerified,
        authProvider: users.authProvider,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(userWhere)
      .orderBy(desc(users.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize);

    const recentApiLogs = await db
      .select({
        id: apiLogs.id,
        conversionId: apiLogs.conversionId,
        apiEndpoint: apiLogs.apiEndpoint,
        httpStatus: apiLogs.httpStatus,
        errorCode: apiLogs.errorCode,
        safeDiagnostics: apiLogs.safeDiagnostics,
        createdAt: apiLogs.createdAt,
      })
      .from(apiLogs)
      .orderBy(desc(apiLogs.createdAt))
      .limit(25);

    const dbQueryLatencyMs = Date.now() - startTime;

    return {
      usersSummary: {
        totalUsers: userTotals?.totalUsers ?? 0,
        activeUsers: userTotals?.activeUsers ?? 0,
        suspendedUsers: userTotals?.suspendedUsers ?? 0,
        disabledUsers: userTotals?.disabledUsers ?? 0,
        adminUsers: userTotals?.adminUsers ?? 0,
        activeSessions: activeSessionsRow?.activeSessions ?? 0,
      },
      conversionsSummary: {
        totalConversions: convTotals?.totalConversions ?? 0,
        completedConversions: convTotals?.completedConversions ?? 0,
        failedConversions: convTotals?.failedConversions ?? 0,
        avgDurationMs: convTotals?.avgDurationMs ?? 0,
        totalUsageUnits: Number(usageTotals?.totalUnits ?? 0),
        byType: {
          image_to_text: convTotals?.imageCount ?? 0,
          voice_to_text: convTotals?.voiceCount ?? 0,
          text_to_voice: convTotals?.ttsCount ?? 0,
        },
      },
      storageSummary: {
        totalFiles: fileTotals?.totalFiles ?? 0,
        totalBytes: Number(fileTotals?.totalBytes ?? 0),
      },
      databaseHealth: {
        status: 'healthy',
        dialect: 'postgresql',
        queryLatencyMs: dbQueryLatencyMs,
        pool: getPoolMetrics(),
      },
      usersList: {
        total: filteredCountRow?.total ?? 0,
        items: userRows,
      },
      recentApiLogs,
    };
  } catch (err) {
    return wrapDatabaseError('getAdminOverview', err);
  }
}

export async function adminUpdateUser(params: {
  targetUserId: string;
  actingAdminId: string;
  accountStatus?: AccountStatus;
  role?: UserRole;
}) {
  if (params.targetUserId === params.actingAdminId) {
    if (params.accountStatus && params.accountStatus !== 'active') {
      throw new DatabaseServiceError(
        400,
        'SELF_LOCKOUT_PREVENTED',
        'Administrators cannot suspend or disable their own active account.'
      );
    }
    if (params.role && params.role !== 'admin') {
      throw new DatabaseServiceError(
        400,
        'SELF_DEMOTION_PREVENTED',
        'Administrators cannot remove their own admin role.'
      );
    }
  }

  try {
    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.targetUserId))
        .limit(1);

      if (!existing) {
        throw new DatabaseServiceError(404, 'USER_NOT_FOUND', 'Target user account not found.');
      }

      const nextStatus = params.accountStatus ?? existing.accountStatus;
      const nextRole = params.role ?? existing.role;
      const now = new Date();

      const [row] = await tx
        .update(users)
        .set({
          accountStatus: nextStatus,
          role: nextRole,
          sessionVersion:
            nextStatus !== 'active' ? sql`${users.sessionVersion} + 1` : existing.sessionVersion,
          updatedAt: now,
        })
        .where(eq(users.id, params.targetUserId))
        .returning({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          role: users.role,
          accountStatus: users.accountStatus,
          emailVerified: users.emailVerified,
          authProvider: users.authProvider,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      if (nextStatus !== 'active') {
        await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.userId, params.targetUserId), isNull(sessions.revokedAt)));
      }

      return row;
    });

    return updated;
  } catch (err) {
    return wrapDatabaseError('adminUpdateUser', err);
  }
}
