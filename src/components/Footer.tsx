import { ArrowUp, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PLATFORM_CONFIG } from '../config/platform';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  const reducedMotion = useReducedMotion();
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* About */}
          <div className="space-y-4 md:col-span-5">
            <BrandLogo />
            <p className="max-w-sm text-sm leading-relaxed text-[var(--text-muted)]">
              CONVERTIQ is an AI multimodal conversion platform focused on three core workflows:
              Image to Text, Voice to Text, and Text to Voice. Built for clarity, accessibility,
              and minimal data retention.
            </p>
            <p className="font-mono text-xs text-[var(--text-muted)]">
              
            </p>
          </div>

          {/* Tools */}
          <div className="space-y-3 md:col-span-2">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Tools
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  to="/image-to-text"
                  className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Image to Text
                </Link>
              </li>
              <li>
                <Link
                  to="/voice-to-text"
                  className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Voice to Text
                </Link>
              </li>
              <li>
                <Link
                  to="/text-to-voice"
                  className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Text to Voice
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact & Legal */}
          <div className="space-y-3 md:col-span-3">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Contact &amp; Legal
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  to="/contact"
                  className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Contact Support
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalDoc('privacy')}
                  className="text-left text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Privacy Policy (Draft Placeholder)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalDoc('terms')}
                  className="text-left text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  Terms of Service (Draft Placeholder)
                </button>
              </li>
            </ul>
          </div>

          {/* Social & Back to top */}
          <div className="flex flex-col justify-between space-y-4 md:col-span-2">
            <div className="space-y-2">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Social
              </h2>
              {PLATFORM_CONFIG.socialLinks.length > 0 ? (
                <ul className="space-y-2 text-sm">
                  {PLATFORM_CONFIG.socialLinks.map((social) => (
                    <li key={social.label}>
                      <a
                        href={social.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                      >
                        {social.label}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  External social channels are not configured in this build.
                </p>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={scrollToTop}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-subtle)]"
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to top</span>
              </button>
            </div>
          </div>
        </div>

        {/* Legal placeholder inspection box */}
        {legalDoc && (
          <div
            role="region"
            aria-label={legalDoc === 'privacy' ? 'Privacy Policy Placeholder' : 'Terms Placeholder'}
            className="mt-8 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 text-sm"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="font-semibold text-[var(--text-primary)]">
                  {legalDoc === 'privacy'
                    ? 'Privacy Policy — Placeholder for Public Deployment'
                    : 'Terms of Service — Placeholder for Public Deployment'}
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {legalDoc === 'privacy'
                    ? 'Placeholder notice: Final legal copy must be completed before public release. CONVERTIQ isolates conversion history and uploaded/generated media per authenticated account with automatic 30-day expiration and user-controlled deletion.'
                    : 'Placeholder notice: Final Terms of Service covering acceptable use, rate limits, and service disclaimers must be reviewed and inserted prior to public launch.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                aria-label="Dismiss legal notice"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className="mt-10 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-6 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} CONVERTIQ. All rights reserved.</p>
          <p className="font-mono"></p>
        </div>
      </div>
    </footer>
  );
}
