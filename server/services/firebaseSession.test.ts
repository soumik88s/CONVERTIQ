import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  buildClearSessionSetCookieHeader,
  buildSessionSetCookieHeader,
  createSessionCookieValue,
  parseCookieHeader,
  verifySessionCookieValue,
} from './firebaseSession.ts';

test('createSessionCookieValue and verifySessionCookieValue round-trip valid user sessions', () => {
  const secret = crypto.randomBytes(32);
  const cookieVal = createSessionCookieValue(
    {
      uid: 'user_12345',
      email: 'alex@convertiq.test',
      name: 'Alex Rivera',
      emailVerified: true,
      provider: 'password',
      sessionVersion: 3,
    },
    3600,
    secret
  );

  const verified = verifySessionCookieValue(cookieVal, secret);
  assert.ok(verified);
  assert.equal(verified.uid, 'user_12345');
  assert.equal(verified.email, 'alex@convertiq.test');
  assert.equal(verified.name, 'Alex Rivera');
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.provider, 'password');
  assert.equal(verified.sessionVersion, 3);
});

test('verifySessionCookieValue rejects tampered signatures, wrong secrets, and expired tokens', () => {
  const secret = crypto.randomBytes(32);
  const otherSecret = crypto.randomBytes(32);

  const valid = createSessionCookieValue(
    {
      uid: 'user_12345',
      email: 'alex@convertiq.test',
      name: 'Alex',
      emailVerified: false,
      provider: 'password',
    },
    3600,
    secret
  );

  const [payload, sig] = valid.split('.');
  const tamperedPayload = Buffer.from(
    JSON.stringify({ uid: 'admin_999', email: 'a@b.com', name: 'Admin', expiresAt: 9999999999 })
  ).toString('base64url');

  assert.equal(verifySessionCookieValue(`${tamperedPayload}.${sig}`, secret), null);
  assert.equal(verifySessionCookieValue(`${payload}.invalidsig`, secret), null);
  assert.equal(verifySessionCookieValue(valid, otherSecret), null);

  const expired = createSessionCookieValue(
    {
      uid: 'user_12345',
      email: 'alex@convertiq.test',
      name: 'Alex',
      emailVerified: true,
      provider: 'google.com',
    },
    -10,
    secret
  );
  assert.equal(verifySessionCookieValue(expired, secret), null);
});

test('parseCookieHeader and Set-Cookie helpers handle HTTP-only cookie attributes securely', () => {
  const parsed = parseCookieHeader('foo=bar; convertiq_session=abc.def%3D; theme=dark');
  assert.equal(parsed.foo, 'bar');
  assert.equal(parsed.convertiq_session, 'abc.def=');
  assert.equal(parsed.theme, 'dark');

  const setCookie = buildSessionSetCookieHeader('tok.sig', 120);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=None/);
  assert.match(setCookie, /Partitioned/);

  const cleared = buildClearSessionSetCookieHeader();
  assert.match(cleared, /Max-Age=0/);
});
