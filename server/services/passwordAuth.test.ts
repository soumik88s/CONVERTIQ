import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  normalizeEmail,
  validateDisplayName,
  validateEmailAddress,
  validatePasswordStrength,
  verifyPassword,
} from './passwordAuth.ts';

test('hashPassword uses bcrypt and verifies matching/non-matching passwords', async () => {
  const hash = await hashPassword('StrongPass123');
  assert.ok(hash.startsWith('$2'));
  assert.equal(await verifyPassword('StrongPass123', hash), true);
  assert.equal(await verifyPassword('WrongPass123', hash), false);
});

test('opaque verification and reset tokens hash deterministically without storing raw tokens', () => {
  const { rawToken, tokenHash } = generateOpaqueToken();
  assert.equal(rawToken.length, 64);
  assert.equal(tokenHash.length, 64);
  assert.notEqual(rawToken, tokenHash);
  assert.equal(hashOpaqueToken(` ${rawToken} `), tokenHash);
});

test('email, display name, and password validators enforce secure bounds', () => {
  assert.equal(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
  assert.equal(validateEmailAddress('alice@example.com').valid, true);
  assert.equal(validateEmailAddress('not-an-email').valid, false);
  assert.equal(validateDisplayName('A').valid, false);
  assert.equal(validateDisplayName('Alice Developer').valid, true);
  assert.equal(validatePasswordStrength('short1').valid, false);
  assert.equal(validatePasswordStrength('allletters').valid, false);
  assert.equal(validatePasswordStrength('ValidPass9').valid, true);
});
