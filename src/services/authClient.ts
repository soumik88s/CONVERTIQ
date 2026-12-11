import type { ThemeMode } from '../types/conversion';
import type { VerifiedVoiceId } from './userProfile';

export interface ServerSessionUserInfo {
  uid: string;
  email: string;
  name: string;
  profileImageUrl?: string | null;
  role?: 'user' | 'admin';
  accountStatus?: 'active' | 'suspended' | 'disabled';
  emailVerified: boolean;
  provider: string;
  preferredTheme?: ThemeMode;
  defaultLanguage?: string;
  defaultTtsVoice?: VerifiedVoiceId;
}

export interface UsageSummaryInfo {
  totalConversions: number;
  completedConversions: number;
  failedConversions: number;
  byType: {
    image_to_text: number;
    voice_to_text: number;
    text_to_voice: number;
  };
  storedFilesCount: number;
  storedFilesBytes: number;
}

export interface SubscriptionInfo {
  planName: 'free' | 'pro' | 'enterprise';
  subscriptionStatus: 'active' | 'trialing' | 'past_due' | 'canceled' | 'expired';
  startDate: string;
  expirationDate: string | null;
}

export interface ServerSessionStatusResponse {
  protected: boolean;
  sessionValid: boolean;
  uid: string;
  email: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended' | 'disabled';
  emailVerified: boolean;
  provider: string;
  issuedAt: number;
  expiresAt: number;
  subscription: SubscriptionInfo | null;
  usageSummary: UsageSummaryInfo;
  activeSessionsCount: number;
}

export interface ForgotPasswordResponse {
  emailDeliveryConfigured: boolean;
  message: string;
}

export interface VerificationRequestResponse {
  alreadyVerified: boolean;
  emailDeliveryConfigured: boolean;
  message: string;
}

const JSON_AUTH_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'CONVERTIQ-Auth',
};

async function parseJsonResponse<T>(response: Response): Promise<T & { error?: string }> {
  const raw = await response.text();
  try {
    return JSON.parse(raw) as T & { error?: string };
  } catch {
    throw new Error(
      `Authentication server returned an unexpected response (HTTP ${response.status}).`
    );
  }
}

export async function registerWithServer(params: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  preferredTheme: ThemeMode;
}): Promise<ServerSessionUserInfo> {
  const response = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify(params),
  });

  const data = await parseJsonResponse<{
    authenticated?: boolean;
    user?: ServerSessionUserInfo;
  }>(response);

  if (!response.ok || !data.authenticated || !data.user) {
    throw new Error(data.error || 'Unable to create account. Please try again.');
  }

  return data.user;
}

export async function loginWithServer(params: {
  email: string;
  password: string;
}): Promise<ServerSessionUserInfo> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify(params),
  });

  const data = await parseJsonResponse<{
    authenticated?: boolean;
    user?: ServerSessionUserInfo;
  }>(response);

  if (!response.ok || !data.authenticated || !data.user) {
    throw new Error(data.error || 'Invalid email address or password.');
  }

  return data.user;
}

export async function establishServerSession(idToken: string): Promise<ServerSessionUserInfo> {
  const response = await fetch('/api/auth/session', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify({ idToken }),
  });

  const data = await parseJsonResponse<{
    authenticated?: boolean;
    user?: ServerSessionUserInfo;
  }>(response);

  if (!response.ok || !data.authenticated || !data.user) {
    throw new Error(data.error || 'Unable to establish secure server session.');
  }

  return data.user;
}

export async function fetchServerSession(): Promise<ServerSessionUserInfo | null> {
  try {
    const response = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
    });

    if (!response.ok) {
      return null;
    }

    const data = await parseJsonResponse<{
      authenticated?: boolean;
      user?: ServerSessionUserInfo | null;
    }>(response);

    return data.authenticated && data.user ? data.user : null;
  } catch {
    return null;
  }
}

export async function clearServerSession(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
  }).catch(() => undefined);
}

export async function fetchProtectedSessionStatus(): Promise<ServerSessionStatusResponse> {
  const response = await fetch('/api/account/session-status', {
    method: 'GET',
    credentials: 'include',
  });

  const data = await parseJsonResponse<Partial<ServerSessionStatusResponse>>(response);

  if (!response.ok || !data.sessionValid) {
    throw new Error(data.error || 'Server session is inactive or expired.');
  }

  return data as ServerSessionStatusResponse;
}

export async function revokeOtherServerSessions(): Promise<{ revokedCount: number; message: string }> {
  const response = await fetch('/api/account/revoke-sessions', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
  });

  const data = await parseJsonResponse<{ revokedCount?: number; message?: string }>(response);
  if (!response.ok) {
    throw new Error(data.error || 'Unable to revoke active sessions.');
  }
  return {
    revokedCount: data.revokedCount ?? 0,
    message: data.message || 'Active sessions updated.',
  };
}

export async function requestPasswordReset(email: string): Promise<ForgotPasswordResponse> {
  const response = await fetch('/api/auth/forgot-password', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify({ email }),
  });

  const data = await parseJsonResponse<Partial<ForgotPasswordResponse>>(response);

  if (!response.ok || !data.message) {
    throw new Error(data.error || 'Unable to process password reset request.');
  }

  return {
    emailDeliveryConfigured: Boolean(data.emailDeliveryConfigured),
    message: data.message,
  };
}

export async function verifyServerResetToken(token: string): Promise<{ valid: boolean; email: string }> {
  const response = await fetch(`/api/auth/reset-password/verify?token=${encodeURIComponent(token)}`, {
    method: 'GET',
    credentials: 'include',
  });

  const data = await parseJsonResponse<{ valid?: boolean; email?: string }>(response);

  if (!response.ok || !data.valid || !data.email) {
    throw new Error(data.error || 'This password reset link is invalid or has expired.');
  }

  return { valid: true, email: data.email };
}

export async function confirmServerPasswordReset(params: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ message: string }> {
  const response = await fetch('/api/auth/reset-password', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify(params),
  });

  const data = await parseJsonResponse<{ message?: string }>(response);

  if (!response.ok) {
    throw new Error(data.error || 'Unable to reset password.');
  }

  return {
    message: data.message || 'Your password has been updated.',
  };
}

export async function requestServerEmailVerification(): Promise<VerificationRequestResponse> {
  const response = await fetch('/api/auth/verify-email/request', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
  });

  const data = await parseJsonResponse<Partial<VerificationRequestResponse>>(response);
  if (!response.ok || !data.message) {
    throw new Error(data.error || 'Unable to request email verification.');
  }

  return {
    alreadyVerified: Boolean(data.alreadyVerified),
    emailDeliveryConfigured: Boolean(data.emailDeliveryConfigured),
    message: data.message,
  };
}

export async function confirmServerEmailVerification(token: string): Promise<{ email: string; message: string }> {
  const response = await fetch('/api/auth/verify-email/confirm', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify({ token }),
  });

  const data = await parseJsonResponse<{ email?: string; message?: string }>(response);
  if (!response.ok) {
    throw new Error(data.error || 'Unable to verify email token.');
  }

  return {
    email: data.email || '',
    message: data.message || 'Email verified successfully.',
  };
}

export async function updateServerProfile(params: {
  displayName: string;
  preferredTheme: ThemeMode;
  defaultLanguage: string;
  defaultTtsVoice: VerifiedVoiceId;
}): Promise<ServerSessionUserInfo> {
  const response = await fetch('/api/account/profile', {
    method: 'PATCH',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify(params),
  });

  const data = await parseJsonResponse<{ user?: ServerSessionUserInfo }>(response);

  if (!response.ok || !data.user) {
    throw new Error(data.error || 'Unable to update account settings.');
  }

  return data.user;
}

export async function changeServerPassword(params: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ message: string }> {
  const response = await fetch('/api/account/change-password', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_AUTH_HEADERS,
    body: JSON.stringify(params),
  });

  const data = await parseJsonResponse<{ message?: string }>(response);

  if (!response.ok) {
    throw new Error(data.error || 'Unable to update password.');
  }

  return {
    message: data.message || 'Your password has been updated securely.',
  };
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'This sign-in provider is not enabled in Firebase Authentication.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Try logging in or resetting your password.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Check your credentials and try again.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters including letters and numbers.';
    case 'auth/too-many-requests':
      return 'Too many authentication attempts. Please wait a few minutes and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support for assistance.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/expired-action-code':
      return 'This password reset link has expired. Request a new password reset email.';
    case 'auth/invalid-action-code':
      return 'This password reset link is invalid or has already been used.';
    case 'auth/requires-recent-login':
      return 'For your security, please re-enter your current password or sign in again before changing your password.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication servers. Check your connection and retry.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Authentication request failed. Please try again.';
  }
}
