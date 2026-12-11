import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'formats',
    question: 'Which file formats and inputs are supported?',
    answer:
      'Image to Text accepts JPG, JPEG, PNG, and WebP files up to 10 MB. Voice to Text supports direct browser microphone recording as well as MP3, WAV, WebM, OGG, M4A, and AAC audio files up to 25 MB. Text to Voice accepts plain text and Unicode scripts up to 5,000 characters.',
  },
  {
    id: 'privacy',
    question: 'How are uploaded images, recordings, and API credentials handled?',
    answer:
      'API keys remain strictly on the server and are never exposed to browser bundles. Conversion records and private media are isolated per authenticated account with signed temporary download links, automatic 30-day file expiration, and manual single or full-history deletion.',
  },
  {
    id: 'multilingual',
    question: 'Does CONVERTIQ support multiple languages and non-Latin scripts?',
    answer:
      'Multilingual extraction, transcription, and speech output depend on the active Gemini model capabilities. Original Unicode characters and scripts are preserved wherever supported, and unsupported language selections are surfaced clearly rather than silently altered.',
  },
  {
    id: 'limitations',
    question: 'What are the accuracy and processing limitations?',
    answer:
      'Optical text extraction depends on image resolution, lighting, and handwriting legibility. Speech transcription depends on audio clarity and background noise. CONVERTIQ does not guarantee 100% accuracy and provides editable output fields so you can review and adjust results before exporting.',
  },
  {
    id: 'downloads',
    question: 'How can I export conversion results?',
    answer:
      'Extracted image text and audio transcriptions can be copied directly to the clipboard or downloaded as plain .TXT files. Text to Voice outputs can be previewed in the browser player and downloaded in the audio format returned by the server.',
  },
];

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0].id);

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" aria-labelledby="faq-heading" className="border-t border-[var(--border-subtle)] py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              
            </p>
            <h2
              id="faq-heading"
              className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl text-balance"
            >
              Technical &amp; Format Reference
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Clear answers covering file formats, data handling, multilingual behavior, and export
              options.
            </p>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:col-span-8">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openId === item.id;
              const panelId = `faq-panel-${item.id}`;
              const buttonId = `faq-trigger-${item.id}`;

              return (
                <div key={item.id}>
                  <h3>
                    <button
                      id={buttonId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(item.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--bg-surface-subtle)]/60 sm:px-6 sm:py-5"
                    >
                      <span className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </h3>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    hidden={!isOpen}
                    className="border-t border-[var(--border-subtle)]/60 bg-[var(--bg-canvas)]/40 px-5 py-4 text-sm leading-relaxed text-[var(--text-secondary)] sm:px-6"
                  >
                    {item.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
