import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { useTheme } from '../hooks/useTheme';
import { formatFirebaseAuthError } from '../services/authClient';
import { validateLoginForm, type LoginFormErrors } from '../utils/authValidation';

export function LoginPage() {
  usePageMeta({
    title: 'Log In — CONVERTIQ',
    description: 'Sign in to your CONVERTIQ account to manage your profile and saved workspace preferences.',
  });

  const emailId = useId();
  const passwordId = useId();
  const { theme } = useTheme();
  const { authReady, user, googleAuthEnabled, loginWithEmail, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const locationState = location.state as { from?: string; authNotice?: string } | null;
  const redirectTarget = locationState?.from || '/account';
  const authNotice = locationState?.authNotice || null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginFormErrors>({});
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

    const validation = validateLoginForm({ email, password });
    setErrors(validation.errors);
    if (!validation.valid) {
      return;
    }

    setIsSubmitting(true);
    try {
      await loginWithEmail({
        email,
        password,
        preferredTheme: theme,
      });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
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
          Log in to CONVERTIQ
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          
        </p>
      </div>

      <section className="steel-surface space-y-6 rounded-lg p-6">
        {authNotice && !authError && (
          <StatusBanner variant="info" title="Sign In Required" message={authNotice} />
        )}
        {authError && <StatusBanner variant="error" title="Sign-In Failed" message={authError} />}

        {googleAuthEnabled && (
          <>
            <button
              type="button"
              onClick={handleGoogleSignIn}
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
                <span>Continue with Google</span>
              )}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[var(--border-subtle)]" />
              <span className="mx-3 shrink-0 font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                Or with email
              </span>
              <div className="flex-grow border-t border-[var(--border-subtle)]" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={passwordId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id={passwordId}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                disabled={busy}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                }}
                aria-invalid={Boolean(errors.password)}
                placeholder="Enter your password"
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

          <button
            type="submit"
            disabled={busy}
            aria-busy={isSubmitting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Signing In...</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Log In</span>
              </>
            )}
          </button>
        </form>

        <div className="border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-muted)]">
          Need an account?{' '}
          <Link
            to="/signup"
            state={{ from: redirectTarget, authNotice }}
            className="font-semibold text-[var(--text-primary)] underline underline-offset-4"
          >
            Create a CONVERTIQ account
          </Link>
        </div>
      </section>
    </div>
  );
}
