import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '../hooks/usePageMeta';

export function NotFoundPage() {
  usePageMeta({
    title: '404 Page Not Found — CONVERTIQ',
    description: 'The requested page could not be found on CONVERTIQ.',
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-start justify-center px-4 py-24 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
        Error 404
      </p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl">
        Route Not Found
      </h1>
      <p className="mt-4 max-w-lg text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
        The requested URL does not match any active CONVERTIQ workspace or page. Return home or
        open one of the three conversion tools directly.
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/"
          className="inline-flex h-11 items-center gap-2 rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Home</span>
        </Link>
        <Link
          to="/image-to-text"
          className="inline-flex h-11 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
        >
          Image to Text
        </Link>
        <Link
          to="/voice-to-text"
          className="inline-flex h-11 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
        >
          Voice to Text
        </Link>
        <Link
          to="/text-to-voice"
          className="inline-flex h-11 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
        >
          Text to Voice
        </Link>
      </div>
    </div>
  );
}
