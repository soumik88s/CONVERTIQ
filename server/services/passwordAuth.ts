import crypto from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_KEY_LENGTH = 64;
const BCRYPT_COST_ROUNDS = 12;

// Precomputed dummy bcrypt hash used when email does not exist to prevent timing side-channels
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO6v7k8jG4mQeH3eV1R2aF7wY8zB4pL1K';

export interface AuthValidationResult {
  valid: boolean;
  error?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmailAddress(email: string): AuthValidationResult {
  const trimmed = normalizeEmail(email);
  if (!trimmed) {
    return { valid: false, error: 'Email address is required.' };
  }
  if (trimmed.length < 5 || trimmed.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  return { valid: true };
}

export function validateDisplayName(name: string): AuthValidationResult {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    return { valid: false, error: 'Name must be at least 2 characters.' };
  }
  if (trimmed.length > 100) {
    return { valid: false, error: 'Name must be 100 characters or fewer.' };
  }
  return { valid: true };
}

export function validatePasswordStrength(password: string): AuthValidationResult {
  if (!password) {
    return { valid: false, error: 'Password is required.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      error: 'Password must contain at least one letter and one number.',
    };
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST_ROUNDS);
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) {
    await verifyDummyPassword(password);
    return false;
  }

  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    try {
      return await bcrypt.compare(password, storedHash);
    } catch {
      return false;
    }
  }

  // Legacy scrypt$salt$hash support
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    await verifyDummyPassword(password);
    return false;
  }

  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex || expectedHex.length !== SCRYPT_KEY_LENGTH * 2) {
    await verifyDummyPassword(password);
    return false;
  }

  try {
    const derived = (await scryptAsync(password, saltHex, SCRYPT_KEY_LENGTH)) as Buffer;
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_BCRYPT_HASH).catch(() => false);
}

export function generateOpaqueToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashOpaqueToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function generateResetToken(): { rawToken: string; tokenHash: string } {
  return generateOpaqueToken();
}

export function hashResetToken(rawToken: string): string {
  return hashOpaqueToken(rawToken);
}
