import {
  Download,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { PLATFORM_CONFIG } from '../config/platform';
import { usePageMeta } from '../hooks/usePageMeta';
import { synthesizeSpeech, TtsClientError } from '../services/ttsClient';
import type { TextToVoiceResult, WorkspaceStatus } from '../types/conversion';
import { formatDurationSeconds } from '../utils/format';
import { validateTtsText } from '../utils/validation';

type PlaybackState = 'idle' | 'playing' | 'paused';

export function TextToVoicePage() {
  usePageMeta({
    title: 'Text to Voice — CONVERTIQ',
    description:
      'Convert written text into natural-sounding speech using Gemini Text-to-Speech with verified voices and WAV audio download.',
  });

  const textInputId = useId();
  const languageSelectId = useId();
  const voiceSelectId = useId();
  const scrubberId = useId();

  const [text, setText] = useState('');
  const [language, setLanguage] = useState('auto');
  const [voice, setVoice] = useState<string>(PLATFORM_CONFIG.verifiedTtsVoices[0].id);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<WorkspaceStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [result, setResult] = useState<TextToVoiceResult | null>(null);
  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Revoke object URL and stop audio when replaced or unmounted
  useEffect(() => {
    const activeUrl = result?.audioUrl;
    return () => {
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [result?.audioUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopAudioElement = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setPlaybackState('idle');
    setCurrentTime(0);
  };

  const handleGenerate = async () => {
    const check = validateTtsText(text);
    if (!check.valid) {
      setValidationError(check.error ?? 'Please enter valid text.');
      setStatus('error');
      setStatusMessage(check.error ?? 'Please enter valid text.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    stopAudioElement();
    setValidationError(null);
    setStatus('loading');
    setStatusMessage('Shhh! Your text is learning to speak...');

    try {
      const generated = await synthesizeSpeech(
        {
          text,
          language,
          voice,
        },
        controller.signal
      );

      setResult(generated);
      setDuration(0);
      setCurrentTime(0);
      setPlaybackState('idle');
      setStatus('success');
      setStatusMessage(
        `Speech generated using voice ${generated.selectedVoice} (${generated.mimeType}).`
      );
    } catch (err) {
      if (err instanceof TtsClientError && err.code === 'ABORTED') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to generate speech at this time.';
      setStatus('error');
      setStatusMessage(message);
    }
  };

  const handlePlayOrResume = async () => {
    const audio = audioRef.current;
    if (!audio || !result?.audioUrl) return;
    try {
      await audio.play();
      setPlaybackState('playing');
    } catch {
      setStatus('error');
      setStatusMessage('Browser blocked or failed to start audio playback.');
    }
  };

  const handlePause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setPlaybackState('paused');
  };

  const handleStop = () => {
    stopAudioElement();
  };

  const handleScrub = (nextSeconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = nextSeconds;
    setCurrentTime(nextSeconds);
  };

  const handleDownload = () => {
    if (!result?.audioUrl) return;
    const ext = result.mimeType.includes('wav')
      ? 'wav'
      : result.mimeType.includes('mpeg') || result.mimeType.includes('mp3')
      ? 'mp3'
      : result.mimeType.includes('ogg')
      ? 'ogg'
      : 'audio';
    const anchor = document.createElement('a');
    anchor.href = result.audioUrl;
    anchor.download = `convertiq-speech-${result.selectedVoice.toLowerCase()}.${ext}`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleClear = () => {
    abortRef.current?.abort();
    stopAudioElement();
    setText('');
    setResult(null);
    setDuration(0);
    setCurrentTime(0);
    setValidationError(null);
    setStatus('idle');
    setStatusMessage(null);
  };

  const maxChars = PLATFORM_CONFIG.limits.ttsMaxCharacters;
  const remaining = maxChars - text.length;
  const isGenerating = status === 'loading';
  const hasAudio = Boolean(result?.audioUrl);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-8 space-y-3 border-b border-[var(--border-subtle)] pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
          
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Text to Voice
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
          Convert written text (up to {maxChars.toLocaleString()} characters) into natural-sounding
          speech using server-side Gemini Text-to-Speech. Original Unicode scripts are preserved.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Input Editor Column */}
        <section
          aria-labelledby="tts-input-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
            <h2 id="tts-input-heading" className="text-base font-bold text-[var(--text-primary)]">
              01. Text Editor
            </h2>
            <span
              className={`font-mono text-xs ${
                remaining < 0
                  ? 'font-semibold text-red-600 dark:text-red-400'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {text.length.toLocaleString()} / {maxChars.toLocaleString()} characters
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor={textInputId} className="sr-only">
              Text to convert to speech
            </label>
            <textarea
              id={textInputId}
              rows={11}
              value={text}
              disabled={isGenerating}
              onChange={(event) => {
                setText(event.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Enter or paste text here to synthesize speech..."
              aria-invalid={Boolean(validationError)}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
            />
          </div>

          {validationError && (
            <StatusBanner variant="error" title="Text Validation Error" message={validationError} />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor={languageSelectId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Speech Language
              </label>
              <select
                id={languageSelectId}
                value={language}
                disabled={isGenerating}
                onChange={(event) => setLanguage(event.target.value)}
                className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
              >
                {PLATFORM_CONFIG.conversionLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.nativeName})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label
                htmlFor={voiceSelectId}
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Verified Gemini Voice
              </label>
              <select
                id={voiceSelectId}
                value={voice}
                disabled={isGenerating}
                onChange={(event) => setVoice(event.target.value)}
                className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
              >
                {PLATFORM_CONFIG.verifiedTtsVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.description}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            Language support depends on the active Gemini Text-to-Speech model. Selecting
            Auto-detect lets the model infer the spoken language directly from your text script.
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              aria-busy={isGenerating}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Generating Speech...</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  <span>Generate Speech</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </section>

        {/* Audio Output Column */}
        <section
          aria-labelledby="tts-output-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <h2 id="tts-output-heading" className="text-base font-bold text-[var(--text-primary)]">
              02. Audio Output
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {isGenerating
                ? 'Synthesizing...'
                : hasAudio
                ? `${result?.mimeType}`
                : 'No audio generated'}
            </span>
          </div>

          {status === 'loading' && statusMessage && (
            <StatusBanner variant="info" title="Processing Speech" message={statusMessage} />
          )}

          {status === 'error' && statusMessage && (
            <StatusBanner variant="error" title="Speech Generation Failed" message={statusMessage} />
          )}

          {status === 'success' && statusMessage && (
            <StatusBanner variant="success" title="Speech Ready" message={statusMessage} />
          )}

          {result?.warnings && result.warnings.length > 0 && (
            <StatusBanner
              variant="warning"
              title="Audio Conversion Notice"
              message={result.warnings.join(' ')}
            />
          )}

          {result?.audioUrl && (
            <audio
              ref={audioRef}
              src={result.audioUrl}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration)) {
                  setDuration(el.duration);
                }
              }}
              onTimeUpdate={(e) => {
                setCurrentTime(e.currentTarget.currentTime);
              }}
              onEnded={() => {
                setPlaybackState('idle');
                setCurrentTime(0);
              }}
              onError={() => {
                setStatus('error');
                setStatusMessage('Audio stream could not be decoded by your browser.');
              }}
              className="sr-only"
            />
          )}

          <div className="space-y-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>
                {playbackState === 'playing'
                  ? 'Playing'
                  : playbackState === 'paused'
                  ? 'Paused'
                  : hasAudio
                  ? 'Ready to play'
                  : 'Playback Controls'}
              </span>
              <span className="font-mono">
                {formatDurationSeconds(currentTime)} / {formatDurationSeconds(duration)}
              </span>
            </div>

            <div>
              <label htmlFor={scrubberId} className="sr-only">
                Audio playback position
              </label>
              <input
                id={scrubberId}
                type="range"
                min={0}
                max={duration > 0 ? duration : 1}
                step={0.05}
                value={duration > 0 ? Math.min(currentTime, duration) : 0}
                disabled={!hasAudio || duration <= 0}
                onChange={(e) => handleScrub(Number.parseFloat(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePlayOrResume}
                disabled={!hasAudio || playbackState === 'playing'}
                aria-label={playbackState === 'paused' ? 'Resume speech' : 'Play generated speech'}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{playbackState === 'paused' ? 'Resume' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={handlePause}
                disabled={!hasAudio || playbackState !== 'playing'}
                aria-label="Pause generated speech"
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </button>

              <button
                type="button"
                onClick={handleStop}
                disabled={!hasAudio || (playbackState === 'idle' && currentTime === 0)}
                aria-label="Stop generated speech"
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </div>
          </div>

          {result && (
            <dl className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Voice</dt>
                <dd className="font-mono text-[var(--text-primary)]">{result.selectedVoice}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Language</dt>
                <dd className="font-mono text-[var(--text-primary)]">{result.selectedLanguage}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Format</dt>
                <dd className="font-mono text-[var(--text-primary)]">{result.mimeType}</dd>
              </div>
              {typeof result.processingTimeMs === 'number' && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Processing time</dt>
                  <dd className="font-mono text-[var(--text-primary)]">
                    {result.processingTimeMs} ms
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!hasAudio}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Audio (.WAV)</span>
            </button>
            {status === 'success' && (
              <Link
                to="/history"
                className="inline-flex h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
              >
                View History
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
