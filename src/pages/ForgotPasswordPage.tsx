import { Loader2, Mail } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { formatFirebaseAuthError, type ForgotPasswordResponse } from '../services/authClient';
import { validateEmail } from '../utils/validation';

export function ForgotPasswordPage() {
  usePageMeta({
    title: 'Forgot Password — CONVERTIQ',
    description: 'Request a secure password reset link for your CONVERTIQ account.',
  });

  const emailId = useId();
  const { sendResetEmail } = useAuth();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<ForgotPasswordResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    setResetResult(null);

    const check = validateEmail(email);
    if (!check.valid) {
      setEmailError(check.error ?? 'Enter a valid email address.');
      return;
    }

    setEmailError(null);
    setIsSubmitting(true);
    try {
      const response = await sendResetEmail(email);
      setResetResult(response);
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
          Password Recovery
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Forgot password
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          Enter your account email address to request a secure single-use password reset token.
        </p>
      </div>

      <section className="steel-surface space-y-6 rounded-lg p-6">
        {submitError && (
          <StatusBanner variant="error" title="Reset Request Failed" message={submitError} />
        )}

        {resetResult && (
          <StatusBanner
            variant={resetResult.emailDeliveryConfigured ? 'success' : 'info'}
            title={
              resetResult.emailDeliveryConfigured
                ? 'Reset Instructions Sent'
                : 'Reset Token Generated'
            }
            message={resetResult.message}
          />
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor={emailId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Account Email Address
            </label>
            <input
              id={emailId}
              type="email"
              autoComplete="email"
              disabled={isSubmitting}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (emailError) setEmailError(null);
              }}
              aria-invalid={Boolean(emailError)}
              placeholder="name@company.com"
              className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
            />
            {emailError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{emailError}</p>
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
                <span>Requesting Reset Link...</span>
              </>
            ) : (
              <>
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>Send Password Reset Email</span>
              </>
            )}
          </button>
        </form>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-muted)]">
          <Link to="/login" className="font-semibold text-[var(--text-primary)] hover:underline">
            Back to Log In
          </Link>
          <Link to="/reset-password" className="hover:text-[var(--text-primary)] hover:underline">
            Have a reset link?
          </Link>
        </div>
      </section>
    </div>
  );
}
