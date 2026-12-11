import { CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { useTheme } from '../hooks/useTheme';
import { confirmServerEmailVerification } from '../services/authClient';

export function VerifyEmailPage() {
  usePageMeta({
    title: 'Verify Email — CONVERTIQ',
    description: 'Confirm your CONVERTIQ account email address.',
  });

  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';
  const { theme } = useTheme();
  const { user, refreshUserProfile } = useAuth();

  const [state, setState] = useState<'verifying' | 'success' | 'error'>(
    token ? 'verifying' : 'error'
  );
  const [message, setMessage] = useState(
    token ? 'Confirming your email verification token...' : 'Missing verification token.'
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    confirmServerEmailVerification(token)
      .then(async (res) => {
        if (!active) return;
        setState('success');
        setMessage(res.message);
        if (user) {
          await refreshUserProfile(theme).catch(() => undefined);
        }
      })
      .catch((err) => {
        if (!active) return;
        setState('error');
        setMessage(
          err instanceof Error
            ? err.message
            : 'This verification link is invalid or has expired.'
        );
      });

    return () => {
      active = false;
    };
  }, [token, refreshUserProfile, theme, user]);

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <section className="steel-surface space-y-5 rounded-lg p-6 text-center">
        {state === 'verifying' ? (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[var(--text-primary)]" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--text-primary)]">Verifying Email</h1>
            <p className="text-sm text-[var(--text-secondary)]">{message}</p>
          </>
        ) : state === 'success' ? (
          <>
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--text-primary)]">Email Verified</h1>
            <p className="text-sm text-[var(--text-secondary)]">{message}</p>
            <Link
              to={user ? '/account' : '/login'}
              className="inline-flex h-10 items-center justify-center rounded-md bg-[var(--accent-surface)] px-5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-surface-hover)]"
            >
              {user ? 'Return to Account Settings' : 'Log In to CONVERTIQ'}
            </Link>
          </>
        ) : (
          <>
            <ShieldAlert className="mx-auto h-8 w-8 text-red-600 dark:text-red-400" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--text-primary)]">Verification Failed</h1>
            <p className="text-sm text-[var(--text-secondary)]">{message}</p>
            <Link
              to={user ? '/account' : '/login'}
              className="inline-flex h-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              {user ? 'Back to Account' : 'Go to Login'}
            </Link>
          </>
        )}
      </section>
    </div>
  );
}
