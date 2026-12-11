
import { ArrowRight, AudioLines, FileText, Image as ImageIcon, Lock, LogIn, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaqAccordion } from '../components/FaqAccordion';
import { NewsletterSection } from '../components/NewsletterSection';
import { PricingSection } from '../components/PricingSection';
import { ScrollReveal } from '../components/ScrollReveal';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { useReducedMotion } from '../hooks/useReducedMotion';

const TOOL_CARDS = [
  {
    title: 'Image to Text',
    description:
      'Upload an image and extract readable text alongside an objective visual description.',
    route: '/image-to-text',
    formats: 'JPG · JPEG · PNG · WebP · Max 10 MB',
    actionLabel: 'Open Image Analyzer',
    icon: ImageIcon,
  },
  {
    title: 'Voice to Text',
    description:
      'Record directly from your microphone or upload audio files to transcribe spoken words.',
    route: '/voice-to-text',
    formats: 'Mic · MP3 · WAV · WebM · OGG · Max 25 MB',
    actionLabel: 'Open Voice Analyzer',
    icon: AudioLines,
  },
  {
    title: 'Text to Voice',
    description:
      'Turn written passages and multilingual scripts into natural-sounding playable speech.',
    route: '/text-to-voice',
    formats: 'Unicode Text · Up to 5,000 chars',
    actionLabel: 'Open Text Analyzer',
    icon: FileText,
  },
];

const WORKFLOW_STEPS = [
  {
    title: 'Select a conversion tool',
    detail: 'Choose Image to Text, Voice to Text, or Text to Voice from the main workspace.',
  },
  {
    title: 'Upload, record, or enter content',
    detail: 'Provide your image file, live microphone recording, audio clip, or written text.',
  },
  {
    title: 'Let AI process it',
    detail: 'Server-side multimodal Gemini models analyze or synthesize your input securely.',
  },
  {
    title: 'Review and export the result',
    detail: 'Inspect, edit text outputs if needed, copy to clipboard, or download your result.',
  },
];

const PLATFORM_SPECS = [
  {
    value: '3 Tools',
    detail: 'Focused strictly on Image to Text, Voice to Text, and Text to Voice.',
  },
  {
    value: 'Client + Server',
    detail: 'Strict MIME type, extension, and byte-limit enforcement before processing.',
  },
  {
    value: '30-Day Private Storage',
    detail: 'History and private files stay isolated per account with signed downloads and manual delete.',
  },
  {
    value: 'Unicode Preserved',
    detail: 'Maintains original scripts, line breaks, and formatting across supported languages.',
  },
];

export function HomePage() {
  usePageMeta({
    title: 'CONVERTIQ — Convert Anything. Instantly.',
    description:
      'CONVERTIQ is an AI multimodal conversion platform offering Image to Text, Voice to Text, and Text to Voice workspaces.',
  });

  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const [parallaxOffset, setParallaxOffset] = useState(0);

  useEffect(() => {
    if (reducedMotion) {
      setParallaxOffset(0);
      return;
    }

    const handleScroll = () => {
      const y = window.scrollY;
      setParallaxOffset(Math.min(y * 0.14, 48));
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [reducedMotion]);

  return (
    <div>
      {/* Hero Section */}
      <section className="industrial-grid-bg relative overflow-hidden border-b border-[var(--border-subtle)] py-14 sm:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-12 mx-auto h-px max-w-6xl bg-gradient-to-r from-transparent via-[var(--border-strong)] to-transparent opacity-60"
          style={{
            transform: reducedMotion
              ? undefined
              : `translate3d(0, ${parallaxOffset}px, 0)`,
          }}
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl space-y-5">

            <h1 className="text-[clamp(2.8rem,5.5vw,4.8rem)] font-bold leading-[1.04] tracking-tight text-[var(--text-primary)] text-balance">
              Convert Anything. Instantly.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
              CONVERTIQ unifies three focused AI conversion workspaces in a single interface:
              extract readable text from images, transcribe spoken audio into editable text, and
              synthesize written passages into clear speech.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user ? (
                <>
                  <a
                    href="#tools"
                    className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent-surface)] px-6 text-sm font-semibold text-[var(--accent-text)] transition-colors duration-150 hover:bg-[var(--accent-surface-hover)]"
                  >
                    <span>Explore Tools</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>

                  <Link
                    to="/account"
                    className="inline-flex h-11 items-center whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 text-sm font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                  >
                    Account Settings
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/signup"
                    className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent-surface)] px-6 text-sm font-semibold text-[var(--accent-text)] transition-colors duration-150 hover:bg-[var(--accent-surface-hover)]"
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Create Account</span>
                  </Link>

                  <Link
                    to="/login"
                    className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 text-sm font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>Log In</span>
                  </Link>

                  <a
                    href="#tools"
                    className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap px-3 text-sm font-semibold text-[var(--text-secondary)] underline-offset-4 transition-colors duration-150 hover:text-[var(--text-primary)] hover:underline"
                  >
                    <span>Explore Tools</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </>
              )}
            </div>

          </div>
        </div>
      </section>

      {/* Three Conversion Tool Cards */}
      <section id="tools" aria-labelledby="tools-heading" className="py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl space-y-2">
            <h2
              id="tools-heading"
              className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl text-balance"
            >
              Three Precision Conversion Tools
            </h2>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              {user
                ? 'Select a dedicated workspace below to inspect inputs, validation rules, and export controls.'
                : 'Preview supported inputs and export capabilities below. Log in or create an account to open any conversion workspace.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {TOOL_CARDS.map((tool, index) => {
              const Icon = tool.icon;

              return (
                <ScrollReveal key={tool.route} delayMs={index * 60}>
                  <article className="steel-surface flex h-full flex-col justify-between rounded-lg p-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                        <span className="font-mono text-xs font-medium text-[var(--text-muted)]">
                          0{index + 1}
                        </span>

                        <Icon className="h-5 w-5 text-[var(--text-primary)]" aria-hidden="true" />
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">
                          {tool.title}
                        </h3>

                        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                          {tool.description}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 space-y-4 pt-2">
                      <p className="font-mono text-xs text-[var(--text-muted)]">
                        {tool.formats}
                      </p>

                      <Link
                        to={user ? tool.route : '/login'}
                        className="inline-flex h-10 w-full items-center justify-between rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                      >
                        <span>
                          {user ? tool.actionLabel : `Log in to open ${tool.title}`}
                        </span>

                        {user ? (
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Lock className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                        )}
                      </Link>
                    </div>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl space-y-2">
            <h2
              id="how-it-works-heading"
              className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl text-balance"
            >
              How It Works
            </h2>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              A consistent four-step pipeline across image analysis, audio transcription, and speech
              synthesis.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item, index) => (
              <ScrollReveal key={item.step} delayMs={index * 50}>
                <div className="flex h-full flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6">
                  <div className="space-y-3">
                    <span className="inline-block font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {item.step}
                    </span>

                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      {item.title}
                    </h3>

                    <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                      {item.detail}
                    </p>
                  </div>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture Highlights */}
      <section
        aria-labelledby="specs-heading"
        className="border-t border-[var(--border-subtle)] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl space-y-2">
            <h2
              id="specs-heading"
              className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl text-balance"
            >
              Built for Accuracy &amp; Restraint
            </h2>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Verified system constraints and security boundaries—without inflated telemetry or
              synthetic performance claims.
            </p>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {PLATFORM_SPECS.map((spec) => (
              <div
                key={spec.label}
                className="space-y-2 p-6 sm:border-b sm:border-[var(--border-subtle)] lg:border-b-0"
              >
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  {spec.label}
                </p>

                <p className="font-mono text-lg font-semibold text-[var(--text-primary)]">
                  {spec.value}
                </p>

                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {spec.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PricingSection />
      <FaqAccordion />
      <NewsletterSection />
    </div>
  );
}
