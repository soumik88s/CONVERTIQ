import { Loader2, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const TOOL_AUTH_REQUIRED_MESSAGE =
  'Please log in or create an account to use CONVERTIQ tools.';

const TOOL_PATHS = new Set(['/image-to-text', '/voice-to-text', '/text-to-voice']);

export function ProtectedRoute({
  children,
  requireAdmin = false,
}: {
  children: ReactNode;
  requireAdmin?: boolean;
}) {
  const { authReady, user } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-24">
        <div className="steel-surface flex items-center gap-3 rounded-lg px-5 py-4 text-sm font-medium text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--text-primary)]" aria-hidden="true" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    const requestedPath = `${location.pathname}${location.search}`;
    const authNotice = TOOL_PATHS.has(location.pathname)
      ? TOOL_AUTH_REQUIRED_MESSAGE
      : 'Please log in to access your CONVERTIQ account.';

    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: requestedPath,
          authNotice,
        }}
      />
    );
  }

  if (requireAdmin && user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="steel-surface space-y-4 rounded-lg p-8">
          <ShieldAlert className="mx-auto h-10 w-10 text-red-600 dark:text-red-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Administrator Access Required
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            This console is restricted to authorized CONVERTIQ administrators. Your account does
            not hold administrative permissions.
          </p>
          <div className="pt-2">
            <Link
              to="/account"
              className="inline-flex h-10 items-center justify-center rounded-md bg-[var(--accent-surface)] px-5 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
            >
              Return to Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
