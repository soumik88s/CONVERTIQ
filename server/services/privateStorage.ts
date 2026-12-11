import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSessionSigningKey } from './firebaseSession.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_BUCKET_ROOT = path.resolve(__dirname, '../data/private-bucket');

export const PRIVATE_BUCKET_NAME = 'convertiq-private-storage';
export const DEFAULT_FILE_RETENTION_DAYS = 30;
export const SIGNED_URL_TTL_SECONDS = 15 * 60; // 15 minutes

const ALLOWED_EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
};

export function sanitizeFilename(rawName: string | undefined, fallbackMime: string): string {
  const base = path.basename(String(rawName || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const trimmed = base.slice(0, 120);
  if (trimmed && trimmed !== '.' && trimmed !== '..') {
    return trimmed;
  }
  const ext = ALLOWED_EXTENSION_BY_MIME[fallbackMime.toLowerCase()] || 'bin';
  return `convertiq-asset.${ext}`;
}

export function buildPrivateStorageKey(userId: string, fileId: string, mimeType: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeFile = fileId.replace(/[^a-zA-Z0-9_-]/g, '');
  const now = new Date();
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const ext = ALLOWED_EXTENSION_BY_MIME[mimeType.toLowerCase()] || 'bin';
  return `users/${safeUser}/${ym}/${safeFile}.${ext}`;
}

export function resolveConfinedStoragePath(
  storageKey: string,
  bucketRoot = DEFAULT_BUCKET_ROOT
): string {
  const rootResolved = path.resolve(bucketRoot);
  const candidate = path.resolve(rootResolved, storageKey);
  if (!candidate.startsWith(rootResolved + path.sep)) {
    throw new Error('Invalid private storage key path.');
  }
  return candidate;
}

export async function putPrivateObject(params: {
  userId: string;
  fileId: string;
  mimeType: string;
  buffer: Buffer;
  bucketRoot?: string;
}): Promise<{ storageBucket: string; privateStorageKey: string; fileSize: number }> {
  const normalizedMime = params.mimeType.split(';')[0]?.trim().toLowerCase() || '';
  if (!ALLOWED_EXTENSION_BY_MIME[normalizedMime]) {
    throw new Error(`Unsupported private storage file type: ${normalizedMime || 'unknown'}`);
  }

  const bucketRoot = params.bucketRoot ?? DEFAULT_BUCKET_ROOT;
  const privateStorageKey = buildPrivateStorageKey(params.userId, params.fileId, normalizedMime);
  const targetPath = resolveConfinedStoragePath(privateStorageKey, bucketRoot);

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer, { mode: 0o600 });

  return {
    storageBucket: PRIVATE_BUCKET_NAME,
    privateStorageKey,
    fileSize: params.buffer.length,
  };
}

export async function readPrivateObject(
  privateStorageKey: string,
  bucketRoot = DEFAULT_BUCKET_ROOT
): Promise<Buffer> {
  const targetPath = resolveConfinedStoragePath(privateStorageKey, bucketRoot);
  return fs.readFile(targetPath);
}

export async function deletePrivateObject(
  privateStorageKey: string,
  bucketRoot = DEFAULT_BUCKET_ROOT
): Promise<void> {
  try {
    const targetPath = resolveConfinedStoragePath(privateStorageKey, bucketRoot);
    await fs.unlink(targetPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      console.warn('[CONVERTIQ PrivateStorage] Unable to delete object:', privateStorageKey);
    }
  }
}

export function createSignedDownloadUrl(params: {
  fileId: string;
  userId: string;
  ttlSeconds?: number;
}): { url: string; expiresAt: number } {
  const ttl = params.ttlSeconds ?? SIGNED_URL_TTL_SECONDS;
  const expiresAt = Math.floor(Date.now() / 1000) + ttl;
  const payload = `${params.fileId}:${params.userId}:${expiresAt}`;
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');

  return {
    url: `/api/files/${encodeURIComponent(params.fileId)}/download?expires=${expiresAt}&sig=${encodeURIComponent(sig)}`,
    expiresAt,
  };
}

export function verifySignedDownloadParams(params: {
  fileId: string;
  userId: string;
  expiresRaw: string;
  sigRaw: string;
}): boolean {
  const expiresSec = Number.parseInt(params.expiresRaw, 10);
  if (!Number.isFinite(expiresSec) || expiresSec <= Math.floor(Date.now() / 1000)) {
    return false;
  }
  if (!params.sigRaw || !/^[A-Za-z0-9\-_]+$/.test(params.sigRaw)) {
    return false;
  }

  const payload = `${params.fileId}:${params.userId}:${expiresSec}`;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');

  const providedBuf = Buffer.from(params.sigRaw, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function computeFileExpirationDate(retentionDays = DEFAULT_FILE_RETENTION_DAYS): Date {
  return new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000);
}
