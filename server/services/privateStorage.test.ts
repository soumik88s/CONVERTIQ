import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildPrivateStorageKey,
  createSignedDownloadUrl,
  deletePrivateObject,
  putPrivateObject,
  readPrivateObject,
  resolveConfinedStoragePath,
  sanitizeFilename,
  verifySignedDownloadParams,
} from './privateStorage.ts';

test('sanitizeFilename and resolveConfinedStoragePath prevent directory traversal', () => {
  assert.equal(sanitizeFilename('../../etc/passwd', 'image/png'), 'passwd');
  assert.equal(sanitizeFilename('..', 'image/png'), 'convertiq-asset.png');

  const key = buildPrivateStorageKey('user-123', 'file-456', 'image/png');
  assert.match(key, /^users\/user-123\/\d{4}-\d{2}\/file-456\.png$/);

  assert.throws(() => resolveConfinedStoragePath('../../etc/passwd', '/tmp/bucket-root'));
  assert.throws(() => resolveConfinedStoragePath('/etc/passwd', '/tmp/bucket-root'));
});

test('putPrivateObject, readPrivateObject, and deletePrivateObject round-trip inside confined bucket', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'convertiq-storage-test-'));
  try {
    const payload = Buffer.from('test-binary-payload');
    const stored = await putPrivateObject({
      userId: 'usr_abc',
      fileId: 'fil_123',
      mimeType: 'audio/wav',
      buffer: payload,
      bucketRoot: tempRoot,
    });

    assert.equal(stored.fileSize, payload.length);
    const loaded = await readPrivateObject(stored.privateStorageKey, tempRoot);
    assert.deepEqual(loaded, payload);

    await deletePrivateObject(stored.privateStorageKey, tempRoot);
    await assert.rejects(() => readPrivateObject(stored.privateStorageKey, tempRoot));

    await assert.rejects(() =>
      putPrivateObject({
        userId: 'usr_abc',
        fileId: 'fil_bad',
        mimeType: 'application/x-msdownload',
        buffer: payload,
        bucketRoot: tempRoot,
      })
    );
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test('createSignedDownloadUrl and verifySignedDownloadParams enforce ownership, signature, and expiry', () => {
  const signed = createSignedDownloadUrl({
    fileId: '11111111-1111-4111-8111-111111111111',
    userId: '22222222-2222-4222-8222-222222222222',
    ttlSeconds: 300,
  });

  const parsedUrl = new URL(`http://localhost${signed.url}`);
  const expiresRaw = parsedUrl.searchParams.get('expires') || '';
  const sigRaw = parsedUrl.searchParams.get('sig') || '';

  assert.equal(
    verifySignedDownloadParams({
      fileId: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      expiresRaw,
      sigRaw,
    }),
    true
  );

  // Different user must fail signature verification
  assert.equal(
    verifySignedDownloadParams({
      fileId: '11111111-1111-4111-8111-111111111111',
      userId: '33333333-3333-4333-8333-333333333333',
      expiresRaw,
      sigRaw,
    }),
    false
  );

  // Expired signature must fail
  assert.equal(
    verifySignedDownloadParams({
      fileId: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      expiresRaw: String(Math.floor(Date.now() / 1000) - 10),
      sigRaw,
    }),
    false
  );
});
