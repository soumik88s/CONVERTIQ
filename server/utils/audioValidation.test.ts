import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapPcm16LeAsWav } from './audioFormat.ts';
import { detectAudioMimeFromMagicBytes, validateServerAudioPayload } from './audioValidation.ts';

test('detectAudioMimeFromMagicBytes detects WAV, OGG, WebM, MP3, M4A and rejects non-audio', () => {
  const wav = wrapPcm16LeAsWav(Buffer.alloc(32, 0), 24000, 1, 16);
  assert.equal(detectAudioMimeFromMagicBytes(wav), 'audio/wav');

  const ogg = Buffer.from([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]);
  assert.equal(detectAudioMimeFromMagicBytes(ogg), 'audio/ogg');

  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);
  assert.equal(detectAudioMimeFromMagicBytes(webm), 'audio/webm');

  const mp3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
  assert.equal(detectAudioMimeFromMagicBytes(mp3), 'audio/mpeg');

  const m4a = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
  assert.equal(detectAudioMimeFromMagicBytes(m4a), 'audio/mp4');

  assert.equal(detectAudioMimeFromMagicBytes(Buffer.from('<html>not audio</html>')), null);
});

test('validateServerAudioPayload accepts valid audio with codec MIME params and rejects spoofing/oversized', () => {
  const webmB64 = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]).toString('base64');
  const valid = validateServerAudioPayload(
    {
      audioBase64: webmB64,
      mimeType: 'audio/webm;codecs=opus',
      fileName: 'recording.webm',
      languageHint: 'en',
    },
    25 * 1024 * 1024
  );
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.data.mimeType, 'audio/webm');
  }

  const spoofed = validateServerAudioPayload(
    {
      audioBase64: Buffer.from('<script>bad()</script>').toString('base64'),
      mimeType: 'audio/webm',
    },
    25 * 1024 * 1024
  );
  assert.equal(spoofed.valid, false);
  if (!spoofed.valid) {
    assert.equal(spoofed.statusCode, 400);
  }

  const oversized = validateServerAudioPayload(
    { audioBase64: webmB64, mimeType: 'audio/webm' },
    4
  );
  assert.equal(oversized.valid, false);
  if (!oversized.valid) {
    assert.equal(oversized.statusCode, 413);
  }
});
