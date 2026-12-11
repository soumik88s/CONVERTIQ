import {
  CheckCircle2,
  History,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { PLATFORM_CONFIG } from '../config/platform';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { useTheme } from '../hooks/useTheme';
import {
  fetchProtectedSessionStatus,
  formatFirebaseAuthError,
  revokeOtherServerSessions,
  type ServerSessionStatusResponse,
} from '../services/authClient';
import { formatBytes } from '../utils/format';
import type { VerifiedVoiceId } from '../services/userProfile';
import type { ThemeMode } from '../types/conversion';
import {
  validateConfirmPassword,
  validateDisplayName,
  validatePassword,
} from '../utils/authValidation';

export function AccountPage() {
  usePageMeta({
    title: 'Account & Profile — CONVERTIQ',
    description: 'Manage your CONVERTIQ profile, saved conversion defaults, and security settings.',
  });

  const displayNameId = useId();
  const preferredThemeId = useId();
  const defaultLanguageId = useId();
  const defaultVoiceId = useId();
  const currentPasswordId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();

  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const {
    user,
    profile,
    serverSession,
    logout,
    resendVerificationEmail,
    refreshUserProfile,
    saveAccountSettings,
    changePassword,
  } = useAuth();

  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [preferredTheme, setPreferredTheme] = useState<ThemeMode>(
    profile?.preferredTheme || theme
  );
  const [defaultLanguage, setDefaultLanguage] = useState(
    profile?.defaultLanguage || 'auto'
  );
  const [defaultTtsVoice, setDefaultTtsVoice] = useState<VerifiedVoiceId>(
    profile?.defaultTtsVoice || 'Kore'
  );

  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);

  const [sessionDetails, setSessionDetails] = useState<ServerSessionStatusResponse | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [sessionActionMessage, setSessionActionMessage] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
    if (profile) {
      setPreferredTheme(profile.preferredTheme);
      setDefaultLanguage(profile.defaultLanguage);
      setDefaultTtsVoice(profile.defaultTtsVoice);
    }
  }, [profile, user]);

  const [sessionRefreshTick, setSessionRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchProtectedSessionStatus()
      .then((res) => {
        if (active) {
          setSessionDetails(res);
          setSessionError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setSessionError(err instanceof Error ? err.message : 'Unable to verify server cookie.');
        }
      });
    return () => {
      active = false;
    };
  }, [user?.uid, serverSession?.uid, sessionRefreshTick]);

  const hasPasswordProvider = Boolean(
    user?.provider === 'password' ||
      user?.providerData?.some((entry) => entry.providerId === 'password')
  );

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileStatus(null);

    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.valid) {
      setProfileStatus({ type: 'error', message: nameCheck.error || 'Invalid display name.' });
      return;
    }

    setProfileSaving(true);
    try {
      await saveAccountSettings({
        displayName,
        preferredTheme,
        defaultLanguage,
        defaultTtsVoice,
      });
      setTheme(preferredTheme);
      setSessionRefreshTick((prev) => prev + 1);
      setProfileStatus({
        type: 'success',
        message: 'Profile and workspace preferences saved to your account.',
      });
    } catch (err) {
      setProfileStatus({
        type: 'error',
        message: formatFirebaseAuthError(err),
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyBusy(true);
    setVerifyStatus(null);
    try {
      const response = await resendVerificationEmail();
      if (response && typeof response === 'object' && 'message' in response) {
        setVerifyStatus(response.message);
      } else {
        setVerifyStatus('Verification email dispatched. Check your inbox and click Refresh Status.');
      }
      setSessionRefreshTick((prev) => prev + 1);
    } catch (err) {
      setVerifyStatus(formatFirebaseAuthError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRefreshStatus = async () => {
    setVerifyBusy(true);
    setVerifyStatus(null);
    try {
      await refreshUserProfile(theme);
      setSessionRefreshTick((prev) => prev + 1);
      setVerifyStatus('Account verification status refreshed.');
    } catch (err) {
      setVerifyStatus(formatFirebaseAuthError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingSessions(true);
    setSessionActionMessage(null);
    setSessionError(null);
    try {
      const result = await revokeOtherServerSessions();
      setSessionActionMessage(result.message);
      setSessionRefreshTick((prev) => prev + 1);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Unable to revoke active sessions.');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordFeedback(null);

    if (!currentPassword) {
      setPasswordFeedback({ type: 'error', message: 'Enter your current password.' });
      return;
    }
    const newPassCheck = validatePassword(newPassword);
    if (!newPassCheck.valid) {
      setPasswordFeedback({
        type: 'error',
        message: newPassCheck.error || 'Invalid new password.',
      });
      return;
    }
    const confirmCheck = validateConfirmPassword(newPassword, confirmNewPassword);
    if (!confirmCheck.valid) {
      setPasswordFeedback({
        type: 'error',
        message: confirmCheck.error || 'Passwords do not match.',
      });
      return;
    }

    setPasswordBusy(true);
    try {
      await changePassword({
        currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSessionRefreshTick((prev) => prev + 1);
      setPasswordFeedback({
        type: 'success',
        message: 'Your password has been updated securely.',
      });
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        message: formatFirebaseAuthError(err),
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const providerLabel =
    serverSession?.provider === 'google.com' ||
    user?.providerData?.some((p) => p.providerId === 'google.com')
      ? 'Google Sign-In'
      : 'Email & Password';

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
            
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Account &amp; Profile Settings
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
           
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/history"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Conversion History</span>
          </Link>
          {user?.role === 'admin' && (
            <Link
              to="/admin"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Admin Console</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {user && !user.emailVerified && (
        <div className="mb-8 space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Email verification pending
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Verify {user.email} to confirm account ownership and receive security notifications.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={verifyBusy}
                onClick={handleResendVerification}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
              >
                <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resend Verification</span>
              </button>
              <button
                type="button"
                disabled={verifyBusy}
                onClick={handleRefreshStatus}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent-surface)] px-3 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-surface-hover)] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh Status</span>
              </button>
            </div>
          </div>
          {verifyStatus && <p className="text-xs text-[var(--text-primary)]">{verifyStatus}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Account Overview & HTTP-Only Server Session Card */}
        <section
          aria-labelledby="account-identity-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <h2
              id="account-identity-heading"
              className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span>01. Account Identity</span>
            </h2>
            {user?.emailVerified ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Verified
              </span>
            ) : (
              <span className="font-mono text-xs text-amber-700 dark:text-amber-400">
                Unverified
              </span>
            )}
          </div>

          <dl className="space-y-4 text-sm">
            <div>
              <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                Name
              </dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                {profile?.displayName || user?.displayName || 'CONVERTIQ User'}
              </dd>
            </div>

            <div>
              <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                Email
              </dt>
              <dd className="mt-1 break-all text-[var(--text-primary)]">{user?.email}</dd>
            </div>

            <div>
              <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                Authentication Provider
              </dt>
              <dd className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                {providerLabel}
              </dd>
            </div>

            <div>
              <dt className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                User ID
              </dt>
              <dd className="mt-1 break-all font-mono text-xs text-[var(--text-muted)]">
                {user?.uid}
              </dd>
            </div>
          </dl>

          <div className="space-y-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Server Session &amp; Plan</span>
              </div>
              {sessionDetails?.subscription && (
                <span className="rounded bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-mono text-[11px] uppercase text-[var(--text-primary)]">
                  {sessionDetails.subscription.planName} · {sessionDetails.subscription.subscriptionStatus}
                </span>
              )}
            </div>

            {sessionDetails ? (
              <div className="space-y-3">
                <p className="font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
                  HTTP-only cookie active · {sessionDetails.activeSessionsCount} active session(s) ·
                  Expires {new Date(sessionDetails.expiresAt * 1000).toLocaleDateString()}
                </p>

                <dl className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                  <div>
                    <dt className="text-[var(--text-muted)]">Conversions</dt>
                    <dd className="font-mono font-semibold text-[var(--text-primary)]">
                      {sessionDetails.usageSummary.totalConversions} total (
                      {sessionDetails.usageSummary.completedConversions} ok)
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Stored Files</dt>
                    <dd className="font-mono font-semibold text-[var(--text-primary)]">
                      {sessionDetails.usageSummary.storedFilesCount} (
                      {formatBytes(sessionDetails.usageSummary.storedFilesBytes)})
                    </dd>
                  </div>
                </dl>

                {sessionActionMessage && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {sessionActionMessage}
                  </p>
                )}

                <button
                  type="button"
                  disabled={revokingSessions}
                  onClick={() => void handleRevokeOtherSessions()}
                  className="inline-flex h-9 w-full items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
                >
                  {revokingSessions ? 'Revoking Sessions...' : 'Revoke All Other Sessions'}
                </button>
              </div>
            ) : sessionError ? (
              <p className="text-xs text-[var(--text-muted)]">{sessionError}</p>
            ) : (
              <p className="font-mono text-xs text-[var(--text-muted)]">
                Checking server session cookie...
              </p>
            )}
          </div>
        </section>

        {/* Profile Settings & Password Change Column */}
        <div className="space-y-8 lg:col-span-7">
          <section
            aria-labelledby="profile-settings-heading"
            className="steel-surface space-y-6 rounded-lg p-6"
          >
            <div className="border-b border-[var(--border-subtle)] pb-4">
              <h2
                id="profile-settings-heading"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                02. Profile &amp; Workspace Preferences
              </h2>
            </div>

            {profileStatus && (
              <StatusBanner
                variant={profileStatus.type}
                title={profileStatus.type === 'success' ? 'Settings Updated' : 'Update Failed'}
                message={profileStatus.message}
              />
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={displayNameId}
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Display Name
                </label>
                <input
                  id={displayNameId}
                  type="text"
                  disabled={profileSaving}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor={preferredThemeId}
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Preferred Theme
                  </label>
                  <select
                    id={preferredThemeId}
                    disabled={profileSaving}
                    value={preferredTheme}
                    onChange={(event) => setPreferredTheme(event.target.value as ThemeMode)}
                    className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                  >
                    <option value="light">Platinum Light</option>
                    <option value="dark">Charcoal Dark</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={defaultLanguageId}
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Default Language
                  </label>
                  <select
                    id={defaultLanguageId}
                    disabled={profileSaving}
                    value={defaultLanguage}
                    onChange={(event) => setDefaultLanguage(event.target.value)}
                    className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                  >
                    {PLATFORM_CONFIG.conversionLanguages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={defaultVoiceId}
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Default TTS Voice
                  </label>
                  <select
                    id={defaultVoiceId}
                    disabled={profileSaving}
                    value={defaultTtsVoice}
                    onChange={(event) => setDefaultTtsVoice(event.target.value as VerifiedVoiceId)}
                    className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                  >
                    {PLATFORM_CONFIG.verifiedTtsVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label} ({voice.description})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={profileSaving}
                aria-busy={profileSaving}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {profileSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Saving Preferences...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>Save Account Settings</span>
                  </>
                )}
              </button>
            </form>
          </section>

          <section
            aria-labelledby="security-password-heading"
            className="steel-surface space-y-6 rounded-lg p-6"
          >
            <div className="border-b border-[var(--border-subtle)] pb-4">
              <h2
                id="security-password-heading"
                className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>03. Password &amp; Credentials</span>
              </h2>
            </div>

            {hasPasswordProvider ? (
              <form onSubmit={handlePasswordChange} noValidate className="space-y-4">
                {passwordFeedback && (
                  <StatusBanner
                    variant={passwordFeedback.type}
                    title={
                      passwordFeedback.type === 'success'
                        ? 'Password Updated'
                        : 'Password Change Failed'
                    }
                    message={passwordFeedback.message}
                  />
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor={currentPasswordId}
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Current Password
                  </label>
                  <input
                    id={currentPasswordId}
                    type="password"
                    autoComplete="current-password"
                    disabled={passwordBusy}
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor={newPasswordId}
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      New Password
                    </label>
                    <input
                      id={newPasswordId}
                      type="password"
                      autoComplete="new-password"
                      disabled={passwordBusy}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor={confirmPasswordId}
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id={confirmPasswordId}
                      type="password"
                      autoComplete="new-password"
                      disabled={passwordBusy}
                      value={confirmNewPassword}
                      onChange={(event) => setConfirmNewPassword(event.target.value)}
                      className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={passwordBusy}
                  aria-busy={passwordBusy}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {passwordBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <span>Update Password</span>
                  )}
                </button>
              </form>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Your account is signed in via Google Sign-In. Password credentials are managed
                directly through your Google Account security settings.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
