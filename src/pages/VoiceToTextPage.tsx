import {
  AudioLines,
  Check,
  Copy,
  Download,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { PLATFORM_CONFIG } from '../config/platform';
import { usePageMeta } from '../hooks/usePageMeta';
import { transcribeAudioFile, VoiceClientError } from '../services/voiceClient';
import type { WorkspaceStatus } from '../types/conversion';
import { downloadTextFile, formatBytes, formatDurationSeconds } from '../utils/format';
import { validateAudioFile } from '../utils/validation';

type InputMode = 'record' | 'upload';
type RecordingState = 'idle' | 'recording' | 'paused';

function pickSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4',
  ];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('wav')) return 'wav';
  return 'webm';
}

export function VoiceToTextPage() {
  usePageMeta({
    title: 'Voice to Text — CONVERTIQ',
    description:
      'Record microphone audio or upload audio files to generate real multilingual speech transcriptions.',
  });

  const fileInputId = useId();
  const languageSelectId = useId();
  const transcriptionId = useId();

  const [mode, setMode] = useState<InputMode>('record');
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [languageHint, setLanguageHint] = useState('auto');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<WorkspaceStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isEmptyResult, setIsEmptyResult] = useState(false);
  const [processingTimeMs, setProcessingTimeMs] = useState<number | null>(null);

  const [transcription, setTranscription] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stopMediaResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current !== null) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) {
        URL.revokeObjectURL(audioPreviewUrl);
      }
    };
  }, [audioPreviewUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopMediaResources();
    };
  }, []);

  const drawWaveform = (analyser: AnalyserNode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const renderFrame = () => {
      analyser.getByteTimeDomainData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle =
        getComputedStyle(document.documentElement)
          .getPropertyValue('--text-primary')
          .trim() || '#595959';
      ctx.beginPath();

      const sliceWidth = canvas.width / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * canvas.height) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();

      animFrameRef.current = window.requestAnimationFrame(renderFrame);
    };

    renderFrame();
  };

  const startRecording = async () => {
    if (status === 'loading') return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setValidationError(
        'Microphone recording is not supported in this browser. Switch to Upload Audio File instead.'
      );
      return;
    }

    try {
      setValidationError(null);
      setStatus('idle');
      setStatusMessage(null);
      setWarnings([]);
      setIsEmptyResult(false);
      setProcessingTimeMs(null);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = pickSupportedRecorderMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
        const normalizedMime = rawMime.startsWith('video/webm')
          ? rawMime.replace(/^video\/webm/, 'audio/webm')
          : rawMime;

        const blob = new Blob(chunksRef.current, { type: normalizedMime });
        if (blob.size === 0) {
          setValidationError(
            'No audio data was captured during recording. Check microphone input and try again.'
          );
          stopMediaResources();
          setRecordingState('idle');
          return;
        }

        const ext = extensionForMime(normalizedMime);
        const recordedFile = new File([blob], `recording.${ext}`, { type: normalizedMime });

        const check = validateAudioFile(recordedFile);
        if (!check.valid) {
          setValidationError(check.error ?? 'Recorded audio was invalid or empty.');
        } else {
          if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
          setAudioFile(recordedFile);
          setAudioPreviewUrl(URL.createObjectURL(blob));
          setTranscription('');
          setDetectedLanguage(null);
          setWarnings([]);
          setIsEmptyResult(false);
          setProcessingTimeMs(null);
        }

        stopMediaResources();
        setRecordingState('idle');
      };

      // Setup waveform visualizer
      try {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioContextClass) {
          const audioCtx = new AudioContextClass();
          audioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          drawWaveform(analyser);
        }
      } catch {
        // Waveform visualization is progressive enhancement
      }

      recorder.start(250);
      setElapsedSeconds(0);
      setRecordingState('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      stopMediaResources();
      setRecordingState('idle');
      const errorName = err instanceof Error ? err.name : '';
      if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
        setValidationError(
          'Microphone permission was denied. Allow microphone access in browser settings or upload an audio file.'
        );
      } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
        setValidationError(
          'No microphone device was detected. Connect a microphone or upload an audio file instead.'
        );
      } else {
        setValidationError('Unable to access microphone hardware. Try uploading an audio file.');
      }
    }
  };

  const pauseOrResumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    if (recordingState === 'recording') {
      if (typeof recorder.pause !== 'function') {
        setValidationError(
          'Pause and resume controls are not supported by this browser during recording.'
        );
        return;
      }
      recorder.pause();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecordingState('paused');
    } else if (recordingState === 'paused') {
      if (typeof recorder.resume !== 'function') {
        setValidationError(
          'Pause and resume controls are not supported by this browser during recording.'
        );
        return;
      }
      recorder.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
      setRecordingState('recording');
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopMediaResources();
      setRecordingState('idle');
    }
  };

  const handleAudioFileSelection = (file: File | null | undefined) => {
    if (!file) return;
    const result = validateAudioFile(file);
    if (!result.valid) {
      setValidationError(result.error ?? 'Invalid audio file.');
      return;
    }

    abortRef.current?.abort();
    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
    }

    setValidationError(null);
    setStatus('idle');
    setStatusMessage(null);
    setWarnings([]);
    setIsEmptyResult(false);
    setProcessingTimeMs(null);
    setTranscription('');
    setDetectedLanguage(null);
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleAudioFileSelection(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (status === 'loading') return;
    handleAudioFileSelection(event.dataTransfer.files?.[0]);
  };

  const handleClear = () => {
    abortRef.current?.abort();
    if (recordingState !== 'idle') {
      stopRecording();
    }
    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
    }
    setAudioFile(null);
    setAudioPreviewUrl(null);
    setElapsedSeconds(0);
    setValidationError(null);
    setStatus('idle');
    setStatusMessage(null);
    setWarnings([]);
    setIsEmptyResult(false);
    setProcessingTimeMs(null);
    setTranscription('');
    setDetectedLanguage(null);
  };

  const handleTranscribe = async () => {
    const result = validateAudioFile(audioFile);
    if (!result.valid || !audioFile) {
      const msg = result.error ?? 'Please record or upload audio first.';
      setValidationError(msg);
      setStatus('error');
      setStatusMessage(msg);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setValidationError(null);
    setWarnings([]);
    setIsEmptyResult(false);
    setProcessingTimeMs(null);
    setStatus('loading');
    setStatusMessage('Your voice is travelling through the AI universe...');

    try {
      const response = await transcribeAudioFile(
        {
          file: audioFile,
          languageHint,
        },
        controller.signal
      );

      const hasSpeech = response.transcription.trim().length > 0;
      setTranscription(response.transcription);
      setDetectedLanguage(response.detectedLanguage);
      setWarnings(response.warnings);
      setProcessingTimeMs(response.processingTimeMs ?? null);
      setIsEmptyResult(!hasSpeech);
      setStatus('success');
      setStatusMessage(
        hasSpeech
          ? 'Transcription complete. Review and edit the text below before copying or downloading.'
          : 'Audio analyzed, but no spoken words were detected.'
      );
    } catch (err) {
      if (err instanceof VoiceClientError && err.code === 'ABORTED') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Audio transcription failed. Please try again.';
      setStatus('error');
      setStatusMessage(message);
    }
  };

  const handleCopy = async () => {
    if (!transcription.trim()) return;
    try {
      await navigator.clipboard.writeText(transcription);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatus('error');
      setStatusMessage('Clipboard access was denied by your browser.');
    }
  };

  const handleDownloadTxt = () => {
    if (!transcription.trim()) return;
    const header = [
      'CONVERTIQ — Voice to Text Export',
      `Source: ${audioFile?.name ?? 'Microphone Recording'}`,
      `Detected Language: ${detectedLanguage ?? 'None'}`,
      '',
      transcription,
    ].join('\n');
    downloadTextFile('convertiq-voice-to-text.txt', header);
  };

  const isLoading = status === 'loading';

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-8 space-y-3 border-b border-[var(--border-subtle)] pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
          
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Voice to Text
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
          Record directly from your microphone or upload an audio file (MP3, WAV, WebM, OGG, M4A,
          AAC up to 25 MB) to generate real multilingual speech transcriptions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Audio Input Column */}
        <section
          aria-labelledby="voice-input-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <h2 id="voice-input-heading" className="text-base font-bold text-[var(--text-primary)]">
              01. Audio Source
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">Max 25 MB</span>
          </div>

          <div
            role="tablist"
            aria-label="Audio input method"
            className="grid grid-cols-2 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'record'}
              disabled={isLoading}
              onClick={() => setMode('record')}
              className={`h-9 rounded text-xs font-semibold transition-colors disabled:opacity-50 ${
                mode === 'record'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Record Microphone
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'upload'}
              disabled={isLoading}
              onClick={() => setMode('upload')}
              className={`h-9 rounded text-xs font-semibold transition-colors disabled:opacity-50 ${
                mode === 'upload'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Upload Audio File
            </button>
          </div>

          {mode === 'record' ? (
            <div className="space-y-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {recordingState === 'recording'
                    ? 'Recording active'
                    : recordingState === 'paused'
                    ? 'Recording paused'
                    : 'Ready to record'}
                </span>
                <span className="font-mono text-base font-semibold text-[var(--text-primary)]">
                  {formatDurationSeconds(elapsedSeconds)}
                </span>
              </div>

              <canvas
                ref={canvasRef}
                width={360}
                height={64}
                aria-label="Microphone audio waveform visualization"
                className="h-16 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              />

              <div className="flex flex-wrap gap-2">
                {recordingState === 'idle' ? (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={startRecording}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>Start Recording</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={pauseOrResumeRecording}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                    >
                      {recordingState === 'paused' ? (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-[var(--accent-surface)] px-3 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-surface-hover)]"
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div>
              <input
                id={fileInputId}
                type="file"
                accept=".mp3,.wav,.webm,.ogg,.m4a,.aac,audio/*"
                disabled={isLoading}
                onChange={handleInputChange}
                className="sr-only"
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isLoading) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-md border-2 border-dashed px-6 py-10 text-center transition-colors ${
                  isDragging
                    ? 'border-[var(--text-primary)] bg-[var(--bg-surface-subtle)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]/60'
                }`}
              >
                <Upload className="mb-3 h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Drag and drop an audio file
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  MP3, WAV, WebM, OGG, M4A, AAC up to 25 MB
                </p>
                <label
                  htmlFor={fileInputId}
                  className={`mt-4 inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] ${
                    isLoading
                      ? 'pointer-events-none opacity-50'
                      : 'cursor-pointer hover:bg-[var(--bg-surface-subtle)]'
                  }`}
                >
                  <AudioLines className="h-4 w-4" aria-hidden="true" />
                  <span>Browse Audio File</span>
                </label>
              </div>
            </div>
          )}

          {audioFile && audioPreviewUrl && (
            <div className="space-y-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-[var(--text-primary)]">
                  {audioFile.name}
                </span>
                <span className="font-mono text-[var(--text-muted)]">
                  {formatBytes(audioFile.size)}
                </span>
              </div>
              <audio controls src={audioPreviewUrl} className="w-full" />
              <button
                type="button"
                disabled={isLoading}
                onClick={handleClear}
                className="inline-flex h-9 items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-red-600 disabled:opacity-50 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove Audio</span>
              </button>
            </div>
          )}

          {validationError && (
            <StatusBanner variant="error" title="Audio Input Issue" message={validationError} />
          )}

          <div className="space-y-2">
            <label
              htmlFor={languageSelectId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Spoken Language (Optional Hint)
            </label>
            <select
              id={languageSelectId}
              value={languageHint}
              disabled={isLoading}
              onChange={(event) => setLanguageHint(event.target.value)}
              className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none disabled:opacity-60"
            >
              {PLATFORM_CONFIG.conversionLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleTranscribe}
              disabled={!audioFile || recordingState !== 'idle' || isLoading}
              aria-busy={isLoading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Transcribing Audio...</span>
                </>
              ) : (
                <span>Transcribe Audio</span>
              )}
            </button>
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear audio workspace"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </section>

        {/* Output Column */}
        <section
          aria-labelledby="voice-output-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <h2
              id="voice-output-heading"
              className="text-base font-bold text-[var(--text-primary)]"
            >
              02. Transcription Output
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {status === 'success' && (
                <Link
                  to="/history"
                  className="inline-flex h-9 items-center rounded-md border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                >
                  View History
                </Link>
              )}
              <button
                type="button"
                onClick={handleCopy}
                disabled={!transcription.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                disabled={!transcription.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download .TXT</span>
              </button>
            </div>
          </div>

          {status === 'loading' && statusMessage && (
            <StatusBanner variant="info" title="Transcribing Audio" message={statusMessage} />
          )}

          {status === 'error' && statusMessage && (
            <StatusBanner variant="error" title="Transcription Failed" message={statusMessage} />
          )}

          {status === 'success' && statusMessage && (
            <StatusBanner
              variant={isEmptyResult ? 'warning' : 'success'}
              title={isEmptyResult ? 'No Speech Detected' : 'Transcription Complete'}
              message={statusMessage}
            />
          )}

          {warnings.length > 0 &&
            !(
              isEmptyResult &&
              warnings.length === 1 &&
              /no spoken words/i.test(warnings[0])
            ) && (
              <StatusBanner
                variant="warning"
                title="Audio & Transcription Notes"
                message={warnings.join(' ')}
              />
            )}

          <div className="space-y-1 text-xs text-[var(--text-muted)]">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
              
              {processingTimeMs !== null && <span>{processingTimeMs} ms</span>}
            </div>
            <p>Microphone access is requested only when you click Start Recording.</p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor={transcriptionId}
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              Editable Transcription
            </label>
            <textarea
              id={transcriptionId}
              rows={12}
              value={transcription}
              onChange={(event) => setTranscription(event.target.value)}
              placeholder="Record speech or upload an audio file, then click Transcribe Audio to see the verbatim transcription."
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
