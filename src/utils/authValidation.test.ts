import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateConfirmPassword,
  validateDisplayName,
  validateLoginForm,
  validatePassword,
  validateSignupForm,
} from './authValidation.ts';

test('validateDisplayName enforces 2..100 character bounds', () => {
  assert.equal(validateDisplayName('A').valid, false);
  assert.equal(validateDisplayName('Alex').valid, true);
  assert.equal(validateDisplayName('A'.repeat(101)).valid, false);
});

test('validatePassword enforces minimum length and alphanumeric mix', () => {
  assert.equal(validatePassword('short1').valid, false);
  assert.equal(validatePassword('onlyletters').valid, false);
  assert.equal(validatePassword('12345678').valid, false);
  assert.equal(validatePassword('ConvertIQ2026').valid, true);
});

test('validateConfirmPassword checks equality', () => {
  assert.equal(validateConfirmPassword('ConvertIQ2026', 'Mismatch1').valid, false);
  assert.equal(validateConfirmPassword('ConvertIQ2026', 'ConvertIQ2026').valid, true);
});

test('validateSignupForm and validateLoginForm catch field errors accurately', () => {
  const badSignup = validateSignupForm({
    name: ' ',
    email: 'invalid-email',
    password: 'weak',
    confirmPassword: 'other',
  });
  assert.equal(badSignup.valid, false);
  assert.ok(badSignup.errors.name);
  assert.ok(badSignup.errors.email);
  assert.ok(badSignup.errors.password);
  assert.ok(badSignup.errors.confirmPassword);

  const okSignup = validateSignupForm({
    name: 'Samira Patel',
    email: 'samira@example.com',
    password: 'StrongPassword9',
    confirmPassword: 'StrongPassword9',
  });
  assert.equal(okSignup.valid, true);

  const badLogin = validateLoginForm({ email: 'bad', password: '' });
  assert.equal(badLogin.valid, false);
  assert.ok(badLogin.errors.email);
  assert.ok(badLogin.errors.password);
});
