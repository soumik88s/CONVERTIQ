import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { PLATFORM_CONFIG } from '../config/platform';
import { usePageMeta } from '../hooks/usePageMeta';
import { analyzeImageFile, ImageClientError } from '../services/imageClient';
import type { WorkspaceStatus } from '../types/conversion';
import { downloadTextFile, formatBytes } from '../utils/format';
import { validateImageFile } from '../utils/validation';

export function ImageToTextPage() {
  usePageMeta({
    title: 'Image to Text — CONVERTIQ',
    description:
      'Upload JPG, JPEG, PNG, or WebP images to extract printed or handwritten text and generate an objective image description.',
  });

  const fileInputId = useId();
  const languageSelectId = useId();
  const extractedTextId = useId();
  const descriptionTextId = useId();
  const abortRef = useRef<AbortController | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [languageHint, setLanguageHint] = useState<string>('auto');
  const [isDragging, setIsDragging] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<WorkspaceStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isEmptyResult, setIsEmptyResult] = useState(false);
  const [processingTimeMs, setProcessingTimeMs] = useState<number | null>(null);

  const [extractedText, setExtractedText] = useState('');
  const [imageDescription, setImageDescription] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'text' | 'description' | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleFileSelection = (file: File | null | undefined) => {
    if (!file) return;
    const result = validateImageFile(file);
    if (!result.valid) {
      setValidationError(result.error ?? 'Invalid image file.');
      return;
    }

    abortRef.current?.abort();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setValidationError(null);
    setStatus('idle');
    setStatusMessage(null);
    setWarnings([]);
    setIsEmptyResult(false);
    setProcessingTimeMs(null);
    setExtractedText('');
    setImageDescription('');
    setDetectedLanguage(null);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFileSelection(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleFileSelection(event.dataTransfer.files?.[0]);
  };

  const handleReset = () => {
    abortRef.current?.abort();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setValidationError(null);
    setStatus('idle');
    setStatusMessage(null);
    setWarnings([]);
    setIsEmptyResult(false);
    setProcessingTimeMs(null);
    setExtractedText('');
    setImageDescription('');
    setDetectedLanguage(null);
  };

  const handleAnalyze = async () => {
    const check = validateImageFile(selectedFile);
    if (!check.valid || !selectedFile) {
      const msg = check.error ?? 'Please upload a valid image first.';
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
    setStatusMessage('Pixels in, paragraphs out. Brain.exe is running!');

    try {
      const result = await analyzeImageFile(
        {
          file: selectedFile,
          languageHint,
        },
        controller.signal
      );

      const hasExtractedText = result.extractedText.trim().length > 0;
      setExtractedText(result.extractedText);
      setImageDescription(result.imageDescription);
      setDetectedLanguage(result.detectedLanguage);
      setWarnings(result.warnings);
      setProcessingTimeMs(result.processingTimeMs ?? null);
      setIsEmptyResult(!hasExtractedText);
      setStatus('success');
      setStatusMessage(
        hasExtractedText
          ? 'Image analysis complete. Review and edit extracted text below before copying or exporting.'
          : 'Image analyzed, but no readable text was found. An objective image description is provided below.'
      );
    } catch (err) {
      if (err instanceof ImageClientError && err.code === 'ABORTED') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Image analysis failed. Please try again.';
      setStatus('error');
      setStatusMessage(message);
    }
  };

  const handleCopy = async (content: string, field: 'text' | 'description') => {
    if (!content.trim()) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setStatus('error');
      setStatusMessage('Clipboard access was denied by your browser.');
    }
  };

  const handleDownloadTxt = () => {
    if (!extractedText.trim() && !imageDescription.trim()) return;
    const sections = [
      'CONVERTIQ — Image to Text Export',
      `Source File: ${selectedFile?.name ?? 'Unknown'}`,
      `Detected Language: ${detectedLanguage ?? 'None'}`,
      '',
      '--- EXTRACTED TEXT ---',
      extractedText || '(No readable text detected)',
      '',
      '--- IMAGE DESCRIPTION ---',
      imageDescription || '(None)',
    ].join('\n');

    downloadTextFile('convertiq-image-to-text.txt', sections);
  };

  const isLoading = status === 'loading';

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-8 space-y-3 border-b border-[var(--border-subtle)] pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
          
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Image to Text
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
          Upload a JPG, JPEG, PNG, or WebP image (up to 10 MB) to extract printed or legible
          handwritten text and generate an objective visual description. Line breaks and original
          scripts are preserved where supported.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Input Column */}
        <section
          aria-labelledby="image-input-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <h2 id="image-input-heading" className="text-base font-bold text-[var(--text-primary)]">
              01. Input Image
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">Max 10 MB</span>
          </div>

          <input
            id={fileInputId}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            disabled={isLoading}
            onChange={handleInputChange}
            className="sr-only"
          />

          {!selectedFile ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-md border-2 border-dashed px-6 py-12 text-center transition-colors ${
                isDragging
                  ? 'border-[var(--text-primary)] bg-[var(--bg-surface-subtle)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]/60'
              }`}
            >
              <Upload className="mb-3 h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Drag and drop an image here
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                JPG, JPEG, PNG, or WebP up to 10 MB
              </p>
              <label
                htmlFor={fileInputId}
                className="mt-5 inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
              >
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
                <span>Browse Image File</span>
              </label>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`Uploaded preview of ${selectedFile.name}`}
                    referrerPolicy="no-referrer"
                    className="max-h-72 w-full object-contain"
                  />
                ) : (
                  <div className="flex h-48 items-center justify-center text-xs text-[var(--text-muted)]">
                    Preview unavailable
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
                <span className="max-w-[200px] truncate font-medium text-[var(--text-primary)]">
                  {selectedFile.name}
                </span>
                <span className="font-mono text-[var(--text-muted)]">
                  {formatBytes(selectedFile.size)} · {selectedFile.type || 'image'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <label
                  htmlFor={fileInputId}
                  className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors ${
                    isLoading
                      ? 'pointer-events-none opacity-50'
                      : 'cursor-pointer hover:bg-[var(--bg-surface-subtle)]'
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Replace Image</span>
                </label>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={isLoading}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--border-subtle)] bg-transparent px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-red-500/50 hover:text-red-600 disabled:opacity-50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          )}

          {validationError && (
            <StatusBanner variant="error" title="File Validation Error" message={validationError} />
          )}

          <div className="space-y-2">
            <label
              htmlFor={languageSelectId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Expected Content Language (Optional Hint)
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

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!selectedFile || isLoading}
              aria-busy={isLoading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent-surface)] px-5 text-sm font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Analyzing Image...</span>
                </>
              ) : (
                <span>Extract Text &amp; Analyze</span>
              )}
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset image workspace"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </section>

        {/* Output Column */}
        <section
          aria-labelledby="image-output-heading"
          className="steel-surface space-y-6 rounded-lg p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <h2
              id="image-output-heading"
              className="text-base font-bold text-[var(--text-primary)]"
            >
              02. Extraction Results
            </h2>
            <div className="flex items-center gap-2">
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
                onClick={handleDownloadTxt}
                disabled={!extractedText.trim() && !imageDescription.trim()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download .TXT</span>
              </button>
            </div>
          </div>

          {status === 'loading' && statusMessage && (
            <StatusBanner variant="info" title="Analyzing Image" message={statusMessage} />
          )}

          {status === 'error' && statusMessage && (
            <StatusBanner variant="error" title="Analysis Failed" message={statusMessage} />
          )}

          {status === 'success' && statusMessage && (
            <StatusBanner
              variant={isEmptyResult ? 'warning' : 'success'}
              title={isEmptyResult ? 'No Readable Text Found' : 'Extraction Complete'}
              message={statusMessage}
            />
          )}

          {warnings.length > 0 && (
            <StatusBanner
              variant="warning"
              title="Legibility & Extraction Notes"
              message={warnings.join(' ')}
            />
          )}

          <div className="space-y-1 text-xs text-[var(--text-muted)]">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
              
              {processingTimeMs !== null && <span>{processingTimeMs} ms</span>}
            </div>
            <p> </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor={extractedTextId}
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Extracted Text (Editable)
              </label>
              <button
                type="button"
                onClick={() => handleCopy(extractedText, 'text')}
                disabled={!extractedText.trim()}
                className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copiedField === 'text' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id={extractedTextId}
              rows={7}
              value={extractedText}
              onChange={(event) => setExtractedText(event.target.value)}
              placeholder="Upload an image and click Extract Text & Analyze to extract printed or handwritten text."
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 font-mono text-sm leading-relaxed text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor={descriptionTextId}
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Image Description (Editable)
              </label>
              <button
                type="button"
                onClick={() => handleCopy(imageDescription, 'description')}
                disabled={!imageDescription.trim()}
                className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copiedField === 'description' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Description</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id={descriptionTextId}
              rows={4}
              value={imageDescription}
              onChange={(event) => setImageDescription(event.target.value)}
              placeholder="An objective description of the uploaded image will appear here separately from extracted text."
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
