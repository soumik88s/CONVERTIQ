
import { Send } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { StatusBanner } from '../components/StatusBanner';
import { PLATFORM_CONFIG } from '../config/platform';
import { usePageMeta } from '../hooks/usePageMeta';
import type { ContactFormErrors, ContactFormValues } from '../types/conversion';
import { validateContactForm } from '../utils/validation';

const INITIAL_VALUES: ContactFormValues = {
  name: '',
  email: '',
  topic: 'general',
  message: '',
};

export function ContactPage() {
  usePageMeta({
    title: 'Contact — CONVERTIQ',
    description:
      'Contact the CONVERTIQ team for platform questions, tool support, or plan inquiries.',
  });

  const nameId = useId();
  const emailId = useId();
  const topicId = useId();
  const messageId = useId();

  const [values, setValues] =
    useState<ContactFormValues>(INITIAL_VALUES);

  const [errors, setErrors] =
    useState<ContactFormErrors>({});

  const [submittedAttempt, setSubmittedAttempt] =
    useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const validation = validateContactForm(values);

    if (!validation.valid) {
      setErrors(validation.errors);
      setSubmittedAttempt(false);
      return;
    }

    setErrors({});
    setSubmittedAttempt(true);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">

      {/* Page Header */}
      <div className="mb-8 space-y-3 border-b border-[var(--border-subtle)] pb-6">

        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Contact CONVERTIQ
        </h1>

        <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
          Have questions about supported formats, multilingual extraction,
          or upcoming Pro plan allowances? Reach out using the form below.
        </p>

      </div>

      {/* Full Width Contact Form */}
      <div className="grid grid-cols-1 gap-8">

        <section
          aria-labelledby="contact-form-heading"
          className="steel-surface rounded-lg p-6 sm:p-8"
        >

          <h2
            id="contact-form-heading"
            className="mb-6 border-b border-[var(--border-subtle)] pb-4 text-base font-bold text-[var(--text-primary)]"
          >
            Send a Message
          </h2>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-5"
          >

            {/* Name and Email */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">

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
                  value={values.name}
                  onChange={(e) => {
                    setValues({
                      ...values,
                      name: e.target.value,
                    });

                    if (errors.name) {
                      setErrors({
                        ...errors,
                        name: undefined,
                      });
                    }
                  }}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={
                    errors.name ? `${nameId}-error` : undefined
                  }
                  placeholder="Alex Mercer"
                  className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                />

                {errors.name && (
                  <p
                    id={`${nameId}-error`}
                    role="alert"
                    className="text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.name}
                  </p>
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
                  value={values.email}
                  onChange={(e) => {
                    setValues({
                      ...values,
                      email: e.target.value,
                    });

                    if (errors.email) {
                      setErrors({
                        ...errors,
                        email: undefined,
                      });
                    }
                  }}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={
                    errors.email ? `${emailId}-error` : undefined
                  }
                  placeholder="alex@domain.com"
                  className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                />

                {errors.email && (
                  <p
                    id={`${emailId}-error`}
                    role="alert"
                    className="text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.email}
                  </p>
                )}

              </div>

            </div>

            {/* Inquiry Topic */}
            <div className="space-y-1.5">

              <label
                htmlFor={topicId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Inquiry Topic
              </label>

              <select
                id={topicId}
                value={values.topic}
                onChange={(e) =>
                  setValues({
                    ...values,
                    topic: e.target.value as ContactFormValues['topic'],
                  })
                }
                className="h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
              >
                <option value="general">
                  General Platform Question
                </option>

                <option value="support">
                  Conversion Tool Support
                </option>

                <option value="pro-inquiry">
                  Pro Plan &amp; Volume Limits
                </option>

                <option value="privacy">
                  Privacy &amp; Data Handling
                </option>

              </select>

            </div>

            {/* Message */}
            <div className="space-y-1.5">

              <label
                htmlFor={messageId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Message
              </label>

              <textarea
                id={messageId}
                rows={5}
                value={values.message}
                onChange={(e) => {
                  setValues({
                    ...values,
                    message: e.target.value,
                  });

                  if (errors.message) {
                    setErrors({
                      ...errors,
                      message: undefined,
                    });
                  }
                }}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={
                  errors.message ? `${messageId}-error` : undefined
                }
                placeholder="Describe your question or conversion requirement..."
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />

              {errors.message && (
                <p
                  id={`${messageId}-error`}
                  role="alert"
                  className="text-xs text-red-600 dark:text-red-400"
                >
                  {errors.message}
                </p>
              )}

            </div>

            {/* Submission Status */}
            {submittedAttempt &&
              !PLATFORM_CONFIG.contactStatus.backendConfigured && (
                <StatusBanner
                  variant="warning"
                  title="Form Validated — Delivery Endpoint Not Connected"
                  message="Your inputs passed validation, but server-side contact delivery is not yet configured in Phase 1. No message was transmitted."
                />
              )}

            {/* Submit Button */}
            <button
              type="submit"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-[var(--accent-surface)] px-6 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
            >
              <Send
                className="h-4 w-4"
                aria-hidden="true"
              />

              <span>Submit Message</span>
            </button>

          </form>

        </section>

      </div>

    </div>
  );
}
