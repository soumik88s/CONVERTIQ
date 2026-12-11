import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImageMimeFromMagicBytes, validateServerImagePayload } from './imageValidation.ts';

function makeFakePngBuffer(extraBytes = 16): Buffer {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  return Buffer.concat([header, Buffer.alloc(extraBytes, 1)]);
}

function makeFakeJpegBuffer(): Buffer {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
}

function makeFakeWebpBuffer(): Buffer {
  const buf = Buffer.alloc(16, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(8, 4);
  buf.write('WEBP', 8, 'ascii');
  return buf;
}

test('detectImageMimeFromMagicBytes detects JPEG, PNG, and WebP and rejects non-images', () => {
  assert.equal(detectImageMimeFromMagicBytes(makeFakeJpegBuffer()), 'image/jpeg');
  assert.equal(detectImageMimeFromMagicBytes(makeFakePngBuffer()), 'image/png');
  assert.equal(detectImageMimeFromMagicBytes(makeFakeWebpBuffer()), 'image/webp');
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from('<svg></svg>')), null);
});

test('validateServerImagePayload accepts valid image payloads and rejects spoofing or oversized payloads', () => {
  const pngB64 = makeFakePngBuffer().toString('base64');
  const valid = validateServerImagePayload(
    { imageBase64: pngB64, mimeType: 'image/png', fileName: 'receipt.png', languageHint: 'en' },
    10 * 1024 * 1024
  );
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.data.mimeType, 'image/png');
  }

  const spoofed = validateServerImagePayload(
    {
      imageBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      mimeType: 'image/png',
      fileName: 'bad.png',
    },
    10 * 1024 * 1024
  );
  assert.equal(spoofed.valid, false);
  if (!spoofed.valid) {
    assert.equal(spoofed.statusCode, 400);
  }

  const oversized = validateServerImagePayload(
    { imageBase64: pngB64, mimeType: 'image/png' },
    8
  );
  assert.equal(oversized.valid, false);
  if (!oversized.valid) {
    assert.equal(oversized.statusCode, 413);
  }
});
