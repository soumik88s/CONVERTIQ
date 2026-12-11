import { useState, type FormEvent } from 'react';
import { PLATFORM_CONFIG } from '../config/platform';
import { validateEmail } from '../utils/validation';
import { StatusBanner } from './StatusBanner';

export function NewsletterSection() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateEmail(email);

    if (!validation.valid) {
      setError(validation.error ?? 'Invalid email address.');
      setAttemptedSubmit(false);
      return;
    }

    setError(null);
    setAttemptedSubmit(true);
  };

  return (
    <section
      id="newsletter"
      aria-labelledby="newsletter-heading"
      className="border-t border-[var(--border-subtle)] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="steel-surface rounded-lg p-6 sm:p-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-2 lg:col-span-6">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                
              </p>
              <h2
                id="newsletter-heading"
                className="text-2xl font-bold tracking-tight text-[var(--text-primary)]"
              >
                Platform Changelog Notifications
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Receive notes when backend conversion pipelines, language expansions, or export
                formats ship.
              </p>
            </div>

            <div className="space-y-4 lg:col-span-6">
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 sm:flex-row">
                <div className="flex-1">
                  <label htmlFor="newsletter-email" className="sr-only">
                    Email address
                  </label>
                  <input
                    id="newsletter-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="you@domain.com"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'newsletter-email-error' : undefined}
                    className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-11 items-center justify-center whitespace-nowrap shrink-0 rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
                >
                  Notify Me
                </button>
              </form>

              {error && (
                <p id="newsletter-email-error" role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}

              {!PLATFORM_CONFIG.newsletterStatus.providerConfigured && (
                <StatusBanner
                  variant={attemptedSubmit ? 'warning' : 'info'}
                  title={
                    attemptedSubmit
                      ? 'Subscription Not Recorded'
                      : 'Email Provider Not Configured'
                  }
                  message={PLATFORM_CONFIG.newsletterStatus.unavailableMessage}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
