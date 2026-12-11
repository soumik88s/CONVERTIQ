import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { usePageMeta } from '../hooks/usePageMeta';
import {
  confirmServerPasswordReset,
  formatFirebaseAuthError,
  verifyServerResetToken,
} from '../services/authClient';
import { auth } from '../services/firebase';
import { validateConfirmPassword, validatePassword } from '../utils/authValidation';

export function ResetPasswordPage() {
  usePageMeta({
    title: 'Reset Password — CONVERTIQ',
    description: 'Set a new password for your CONVERTIQ account using a verified reset link.',
  });

  const [searchParams] = useSearchParams();
  const serverToken = (searchParams.get('token') || '').trim();
  const oobCode = (searchParams.get('oobCode') || '').trim();
  const mode = (searchParams.get('mode') || '').trim();
  const hasResetCredential = Boolean(serverToken || oobCode);

  const newPasswordId = useId();
  const confirmPasswordId = useId();

  const [checkingCode, setCheckingCode] = useState(hasResetCredential);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ newPassword?: string; confirmPassword?: string }>(
    {}
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    if (!serverToken && !oobCode) {
      setCheckingCode(false);
      return;
    }

    if (serverToken) {
      setCheckingCode(true);
      verifyServerResetToken(serverToken)
        .then((res) => {
          if (!active) return;
          setVerifiedEmail(res.email);
          setCodeError(null);
        })
        .catch((err) => {
          if (!active) return;
          setCodeError(formatFirebaseAuthError(err));
        })
        .finally(() => {
          if (active) setCheckingCode(false);
        });

      return () => {
        active = false;
      };
    }

    if (mode && mode !== 'resetPassword') {
      setCheckingCode(false);
      setCodeError('This action link is not a password reset link.');
      return;
    }

    setCheckingCode(true);
    verifyPasswordResetCode(auth, oobCode)
      .then((accountEmail) => {
        if (!active) return;
        setVerifiedEmail(accountEmail);
        setCodeError(null);
      })
      .catch((err) => {
        if (!active) return;
        setCodeError(formatFirebaseAuthError(err));
      })
      .finally(() => {
        if (active) setCheckingCode(false);
      });

    return () => {
      active = false;
    };
  }, [serverToken, oobCode, mode]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const passCheck = validatePassword(newPassword);
    const confirmCheck = validateConfirmPassword(newPassword, confirmPassword);
    const nextErrors: { newPassword?: string; confirmPassword?: string } = {};
    if (!passCheck.valid) nextErrors.newPassword = passCheck.error;
    if (!confirmCheck.valid) nextErrors.confirmPassword = confirmCheck.error;

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !hasResetCredential) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (serverToken) {
        await confirmServerPasswordReset({
          token: serverToken,
          newPassword,
          confirmPassword,
        });
      } else {
        await confirmPasswordReset(auth, oobCode, newPassword);
      }
      setCompleted(true);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setSubmitError(formatFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-8 space-y-2 border-b border-[var(--border-subtle)] pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
          Security Recovery
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Reset password
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          Verify your password reset link and choose a strong new password.
        </p>
      </div>

      <section className="steel-surface space-y-6 rounded-lg p-6">
        {checkingCode ? (
          <div className="flex items-center gap-3 py-4 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--text-primary)]" aria-hidden="true" />
            <span>Verifying password reset token...</span>
          </div>
        ) : !hasResetCredential ? (
          <div className="space-y-4">
            <StatusBanner
              variant="info"
              title="Reset Link Required"
              message="Open this page using the password reset link sent to your email address. You can request a new reset link anytime."
            />
            <Link
              to="/forgot-password"
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
            >
              Request Password Reset Email
            </Link>
          </div>
        ) : codeError ? (
          <div className="space-y-4">
            <StatusBanner variant="error" title="Invalid or Expired Link" message={codeError} />
            <Link
              to="/forgot-password"
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
            >
              Request a New Reset Email
            </Link>
          </div>
        ) : completed ? (
          <div className="space-y-4">
            <StatusBanner
              variant="success"
              title="Password Updated"
              message="Your password has been reset. You can now sign in with your new password."
            />
            <Link
              to="/login"
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
            >
              Proceed to Log In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {verifiedEmail && (
              <p className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-xs text-[var(--text-secondary)]">
                Resetting password for: {verifiedEmail}
              </p>
            )}

            {submitError && (
              <StatusBanner variant="error" title="Password Reset Failed" message={submitError} />
            )}

            <div className="space-y-1.5">
              <label
                htmlFor={newPasswordId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id={newPasswordId}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={isSubmitting}
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    if (fieldErrors.newPassword) {
                      setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.newPassword)}
                  placeholder="At least 8 characters with letters & numbers"
                  className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-3.5 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.newPassword && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {fieldErrors.newPassword}
                </p>
              )}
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
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={isSubmitting}
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                placeholder="Re-enter your new password"
                className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
              />
              {fieldErrors.confirmPassword && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>Confirm New Password</span>
                </>
              )}
            </button>
          </form>
        )}

        <div className="border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-muted)]">
          <Link to="/login" className="font-semibold text-[var(--text-primary)] hover:underline">
            Return to Log In
          </Link>
        </div>
      </section>
    </div>
  );
}
