import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAudioFile,
  validateContactForm,
  validateEmail,
  validateImageFile,
  validateTtsText,
} from './validation';
import { formatBytes, formatDurationSeconds } from './format';

test('validateImageFile accepts valid JPG, PNG, and WebP files under 10 MB', () => {
  assert.equal(validateImageFile({ name: 'scan.jpg', size: 512000, type: 'image/jpeg' }).valid, true);
  assert.equal(validateImageFile({ name: 'doc.png', size: 1024 * 1024, type: 'image/png' }).valid, true);
  assert.equal(validateImageFile({ name: 'note.webp', size: 2048, type: 'image/webp' }).valid, true);
});

test('validateImageFile rejects unsupported formats, empty files, and oversized files', () => {
  assert.equal(validateImageFile(null).valid, false);
  assert.equal(validateImageFile({ name: 'empty.png', size: 0, type: 'image/png' }).valid, false);
  assert.equal(
    validateImageFile({ name: 'vector.svg', size: 1024, type: 'image/svg+xml' }).valid,
    false
  );
  assert.equal(
    validateImageFile({ name: 'huge.png', size: 11 * 1024 * 1024, type: 'image/png' }).valid,
    false
  );
});

test('validateAudioFile accepts valid audio types including codec parameters and rejects invalid ones', () => {
  assert.equal(
    validateAudioFile({ name: 'recording.webm', size: 64000, type: 'audio/webm;codecs=opus' }).valid,
    true
  );
  assert.equal(validateAudioFile({ name: 'voice.mp3', size: 204800, type: 'audio/mpeg' }).valid, true);
  assert.equal(validateAudioFile({ name: 'empty.wav', size: 0, type: 'audio/wav' }).valid, false);
  assert.equal(
    validateAudioFile({ name: 'script.txt', size: 256, type: 'text/plain' }).valid,
    false
  );
  assert.equal(
    validateAudioFile({ name: 'long.wav', size: 26 * 1024 * 1024, type: 'audio/wav' }).valid,
    false
  );
});

test('validateTtsText enforces non-empty input and max character limit', () => {
  assert.equal(validateTtsText('').valid, false);
  assert.equal(validateTtsText('   \n  ').valid, false);
  assert.equal(validateTtsText('Hello CONVERTIQ').valid, true);
  assert.equal(validateTtsText('a'.repeat(5001)).valid, false);
});

test('validateEmail and validateContactForm enforce expected rules', () => {
  assert.equal(validateEmail('invalid').valid, false);
  assert.equal(validateEmail('user@example.com').valid, true);

  const invalidForm = validateContactForm({
    name: 'A',
    email: 'bad-email',
    topic: 'general',
    message: 'short',
  });
  assert.equal(invalidForm.valid, false);
  assert.ok(invalidForm.errors.name);
  assert.ok(invalidForm.errors.email);
  assert.ok(invalidForm.errors.message);

  const validForm = validateContactForm({
    name: 'Alex Mercer',
    email: 'alex@example.com',
    topic: 'support',
    message: 'I have a question about supported audio formats.',
  });
  assert.equal(validForm.valid, true);
});

test('formatBytes and formatDurationSeconds format deterministically', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.00 MB');
  assert.equal(formatDurationSeconds(0), '00:00');
  assert.equal(formatDurationSeconds(65), '01:05');
});
