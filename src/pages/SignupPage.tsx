import { Eye, EyeOff, Loader2, UserPlus } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { useTheme } from '../hooks/useTheme';
import { formatFirebaseAuthError } from '../services/authClient';
import { validateSignupForm, type SignupFormErrors } from '../utils/authValidation';

export function SignupPage() {
  usePageMeta({
    title: 'Sign Up — CONVERTIQ',
    description: 'Create a CONVERTIQ account to unlock AI conversion tools and save workspace defaults.',
  });

  const nameId = useId();
  const emailId = useId();
  const passwordId = useId();
  const confirmPasswordId = useId();
  const { theme } = useTheme();
  const { authReady, user, googleAuthEnabled, signUpWithEmail, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { from?: string; authNotice?: string } | null;
  const redirectTarget = locationState?.from || '/account';
  const authNotice = locationState?.authNotice || null;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState<SignupFormErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  useEffect(() => {
    if (authReady && user) {
      navigate(redirectTarget, { replace: true });
    }
  }, [authReady, user, navigate, redirectTarget]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError(null);

    const validation = validateSignupForm({
      name,
      email,
      password,
      confirmPassword,
    });
    setErrors(validation.errors);
    if (!validation.valid) {
      return;
    }

    setIsSubmitting(true);
    try {
      await signUpWithEmail({
        name,
        email,
        password,
        confirmPassword,
        preferredTheme: theme,
      });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setAuthError(null);
    setIsGoogleSubmitting(true);
    try {
      await loginWithGoogle(theme);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  const busy = isSubmitting || isGoogleSubmitting;

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-8 space-y-2 border-b border-[var(--border-subtle)] pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
          
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Create your account
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          Register to unlock Image to Text, Voice to Text, and Text to Voice, and save your
          persistent workspace defaults.
        </p>
      </div>

      <section className="steel-surface space-y-6 rounded-lg p-6">
        {authNotice && !authError && (
          <StatusBanner variant="info" title="Account Required" message={authNotice} />
        )}
        {authError && (
          <StatusBanner variant="error" title="Registration Failed" message={authError} />
        )}

        {googleAuthEnabled && (
          <>
            <button
              type="button"
              onClick={handleGoogleSignUp}
              disabled={busy}
              aria-busy={isGoogleSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isGoogleSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Connecting Google Account...</span>
                </>
              ) : (
                <span>Sign up with Google</span>
              )}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[var(--border-subtle)]" />
              <span className="mx-3 shrink-0 font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                Or register with email
              </span>
              <div className="flex-grow border-t border-[var(--border-subtle)]" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor={nameId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Full Name
            </label>
            <input
              id={nameId}
              type="text"
              autoComplete="name"
              disabled={busy}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              aria-invalid={Boolean(errors.name)}
              placeholder="Alex Rivera"
              className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
            />
            {errors.name && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{errors.name}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={emailId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Email Address
            </label>
            <input
              id={emailId}
              type="email"
              autoComplete="email"
              disabled={busy}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
              }}
              aria-invalid={Boolean(errors.email)}
              placeholder="name@company.com"
              className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
            />
            {errors.email && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{errors.email}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={passwordId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id={passwordId}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={busy}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                }}
                aria-invalid={Boolean(errors.password)}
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
            {errors.password && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {errors.password}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={confirmPasswordId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Confirm Password
            </label>
            <input
              id={confirmPasswordId}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              disabled={busy}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                if (errors.confirmPassword) {
                  setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              aria-invalid={Boolean(errors.confirmPassword)}
              placeholder="Re-enter your password"
              className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
            />
            {errors.confirmPassword && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {errors.confirmPassword}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            aria-busy={isSubmitting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Creating Account...</span>
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Create Account</span>
              </>
            )}
          </button>
        </form>

        <div className="border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-muted)]">
          Already have an account?{' '}
          <Link
            to="/login"
            state={{ from: redirectTarget, authNotice }}
            className="font-semibold text-[var(--text-primary)] underline underline-offset-4"
          >
            Log in
          </Link>
        </div>
      </section>
    </div>
  );
}
