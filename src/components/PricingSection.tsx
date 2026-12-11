import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PLATFORM_CONFIG } from '../config/platform';
import { useAuth } from '../context/AuthContext';
import { StatusBanner } from './StatusBanner';

export function PricingSection() {
  const { user } = useAuth();
  return (
    <section id="pricing" aria-labelledby="pricing-heading" className="border-t border-[var(--border-subtle)] py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              
            </p>
            <h2
              id="pricing-heading"
              className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl text-balance"
            >
              Transparent Plan Architecture
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Compare standard individual limits with configurable team allowances.
            </p>
          </div>
        </div>

        <StatusBanner
          variant="info"
          title="Billing Integration Status"
          message={PLATFORM_CONFIG.billingStatus.notice}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {PLATFORM_CONFIG.pricingTiers.map((tier) => (
            <div
              key={tier.id}
              className="steel-surface flex flex-col justify-between rounded-lg p-6 sm:p-8"
            >
              <div className="space-y-6">
                <div className="space-y-2 border-b border-[var(--border-subtle)] pb-5">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-xl font-bold text-[var(--text-primary)]">{tier.name}</h3>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      {tier.billingCycle}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{tier.audience}</p>
                  <p className="pt-2 font-mono text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {tier.priceMonthly}
                  </p>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {tier.summary}
                  </p>
                </div>

                <dl className="space-y-3">
                  {tier.limits.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)]/60 pb-2 text-sm last:border-b-0 last:pb-0"
                    >
                      <dt className="text-[var(--text-muted)]">{item.label}</dt>
                      <dd className="font-mono text-xs font-medium text-[var(--text-primary)]">
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="mt-8 pt-2">
                <Link
                  to={tier.id === 'free' ? (user ? '/image-to-text' : '/signup') : '/contact'}
                  className={`inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 text-sm font-semibold transition-colors duration-150 ${
                    tier.id === 'free'
                      ? 'bg-[var(--accent-surface)] text-[var(--accent-text)] hover:bg-[var(--accent-surface-hover)]'
                      : 'border border-[var(--border-strong)] bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]'
                  }`}
                >
                  <span>
                    {tier.id === 'free' && !user ? 'Create Account to Start' : tier.ctaLabel}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
