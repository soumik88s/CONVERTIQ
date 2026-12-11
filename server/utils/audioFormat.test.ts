import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureBrowserPlayableAudio, wrapPcm16LeAsWav } from './audioFormat.ts';
import { validateServerTtsPayload } from './ttsValidation.ts';

test('wrapPcm16LeAsWav produces a valid 44-byte RIFF WAV header', () => {
  const pcm = Buffer.alloc(4800, 0);
  const wav = wrapPcm16LeAsWav(pcm, 24000, 1, 16);

  assert.equal(wav.length, 44 + 4800);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + 4800);
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(40), 4800);
});

test('ensureBrowserPlayableAudio passes complete RIFF WAV through without double wrapping', () => {
  const originalWav = wrapPcm16LeAsWav(Buffer.from([1, 2, 3, 4]), 24000, 1, 16);
  const result = ensureBrowserPlayableAudio(originalWav, 'audio/wav');

  assert.equal(result.convertedToWav, false);
  assert.equal(result.mimeType, 'audio/wav');
  assert.equal(result.buffer.length, originalWav.length);
});

test('ensureBrowserPlayableAudio wraps raw L16 PCM using MIME sample rate', () => {
  const rawPcm = Buffer.from([10, 0, 20, 0]);
  const result = ensureBrowserPlayableAudio(rawPcm, 'audio/L16;rate=16000');

  assert.equal(result.convertedToWav, true);
  assert.equal(result.mimeType, 'audio/wav');
  assert.equal(result.buffer.length, 44 + 4);
  assert.equal(result.buffer.readUInt32LE(24), 16000);
});

test('validateServerTtsPayload accepts valid request and rejects invalid voice/language/length', () => {
  const ok = validateServerTtsPayload(
    { text: 'Hello CONVERTIQ', voice: 'Kore', language: 'en' },
    5000
  );
  assert.equal(ok.valid, true);

  const empty = validateServerTtsPayload({ text: '   ', voice: 'Kore', language: 'en' }, 5000);
  assert.equal(empty.valid, false);

  const tooLong = validateServerTtsPayload(
    { text: 'x'.repeat(5001), voice: 'Kore', language: 'en' },
    5000
  );
  assert.equal(tooLong.valid, false);

  const badVoice = validateServerTtsPayload(
    { text: 'Hello', voice: 'FakeVoice', language: 'en' },
    5000
  );
  assert.equal(badVoice.valid, false);

  const badLang = validateServerTtsPayload(
    { text: 'Hello', voice: 'Puck', language: 'zz' },
    5000
  );
  assert.equal(badLang.valid, false);
});
