import {
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { usePageMeta } from '../hooks/usePageMeta';
import {
  deleteAllConversionHistory,
  deleteConversionRecord,
  fetchConversionHistory,
  type ConversionHistoryItem,
  type HistoryConversionType,
} from '../services/historyClient';
import { formatBytes } from '../utils/format';

type FilterType = HistoryConversionType | 'all';

function formatTypeLabel(type: HistoryConversionType): string {
  switch (type) {
    case 'image_to_text':
      return 'Image to Text';
    case 'voice_to_text':
      return 'Voice to Text';
    case 'text_to_voice':
      return 'Text to Voice';
  }
}

function TypeIcon({ type }: { type: HistoryConversionType }) {
  switch (type) {
    case 'image_to_text':
      return <ImageIcon className="h-4 w-4 text-[var(--text-primary)]" aria-hidden="true" />;
    case 'voice_to_text':
      return <AudioLines className="h-4 w-4 text-[var(--text-primary)]" aria-hidden="true" />;
    case 'text_to_voice':
      return <Volume2 className="h-4 w-4 text-[var(--text-primary)]" aria-hidden="true" />;
  }
}

function extractPreviewText(item: ConversionHistoryItem): string {
  const out = item.outputMetadata || {};
  const inp = item.inputMetadata || {};
  if (item.conversionType === 'image_to_text') {
    const text = typeof out.extractedText === 'string' ? out.extractedText : '';
    const desc = typeof out.imageDescription === 'string' ? out.imageDescription : '';
    return text || desc || '';
  }
  if (item.conversionType === 'voice_to_text') {
    return typeof out.transcription === 'string' ? out.transcription : '';
  }
  return typeof inp.textPreview === 'string' ? inp.textPreview : '';
}

export function HistoryPage() {
  usePageMeta({
    title: 'Conversion History — CONVERTIQ',
    description:
      'Review, search, filter, download signed media files, or delete your personal CONVERTIQ conversion history.',
  });

  const searchId = useId();
  const typeFilterId = useId();
  const sortOrderId = useId();

  const [typeFilter, setTypeFilter] = useState<FilterType>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<ConversionHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchConversionHistory({
        type: typeFilter,
        q: appliedSearch,
        sort: sortOrder,
        page,
        pageSize: 10,
      });
      setItems(response.items);
      setTotal(response.total);
      setTotalPages(Math.max(1, response.totalPages));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversion history.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, appliedSearch, sortOrder, page]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleApplySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleDeleteOne = async (conversionId: string) => {
    setBusyId(conversionId);
    setError(null);
    setStatusMessage(null);
    try {
      await deleteConversionRecord(conversionId);
      setStatusMessage('Conversion record and any associated private files were deleted.');
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete conversion record.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmClearAll = async () => {
    setClearingAll(true);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await deleteAllConversionHistory();
      setConfirmClearOpen(false);
      setPage(1);
      setStatusMessage(
        result.deletedCount > 0
          ? `Cleared ${result.deletedCount} conversion record(s) from your account.`
          : 'Your conversion history is already empty.'
      );
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear conversion history.');
    } finally {
      setClearingAll(false);
    }
  };

  const handleCopyPreview = async (id: string, text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError('Clipboard access was denied by your browser.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
            Private Account Records
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Conversion History
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
            Review past Image to Text, Voice to Text, and Text to Voice conversions isolated to
            your account. Stored files use private time-limited download links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={loading || total === 0}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear All History</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <section aria-label="History filters" className="steel-surface mb-8 rounded-lg p-5">
        <form onSubmit={handleApplySearch} className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="space-y-1.5 md:col-span-5">
            <label htmlFor={searchId} className="block text-xs font-semibold text-[var(--text-primary)]">
              Search Filenames or Text
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  id={searchId}
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search filename, transcript, or language..."
                  className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-10 items-center rounded-md bg-[var(--accent-surface)] px-4 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-surface-hover)]"
              >
                Search
              </button>
            </div>
          </div>

          <div className="space-y-1.5 md:col-span-4">
            <label htmlFor={typeFilterId} className="block text-xs font-semibold text-[var(--text-primary)]">
              Conversion Type
            </label>
            <select
              id={typeFilterId}
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as FilterType);
                setPage(1);
              }}
              className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
            >
              <option value="all">All Conversion Tools</option>
              <option value="image_to_text">Image to Text</option>
              <option value="voice_to_text">Voice to Text</option>
              <option value="text_to_voice">Text to Voice</option>
            </select>
          </div>

          <div className="space-y-1.5 md:col-span-3">
            <label htmlFor={sortOrderId} className="block text-xs font-semibold text-[var(--text-primary)]">
              Sort Order
            </label>
            <select
              id={sortOrderId}
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as 'newest' | 'oldest');
                setPage(1);
              }}
              className="h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </form>
      </section>

      {error && (
        <div className="mb-6">
          <StatusBanner variant="error" title="History Action Failed" message={error} />
        </div>
      )}

      {statusMessage && (
        <div className="mb-6">
          <StatusBanner variant="success" title="History Updated" message={statusMessage} />
        </div>
      )}

      {/* Confirmation Modal for Clear All */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-clear-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="steel-surface w-full max-w-md space-y-4 rounded-lg p-6 shadow-xl">
            <h2 id="confirm-clear-title" className="text-lg font-bold text-[var(--text-primary)]">
              Clear All Conversion History?
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              This will permanently delete all {total} conversion record(s) and any stored audio or
              image files from your account. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => setConfirmClearOpen(false)}
                className="inline-flex h-10 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => void handleConfirmClearAll()}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {clearingAll ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Confirm Delete All</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Results List */}
      {loading ? (
        <div className="steel-surface flex items-center justify-center gap-3 rounded-lg p-12 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>Loading your conversion history...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="steel-surface space-y-4 rounded-lg p-10 text-center">
          <p className="text-base font-semibold text-[var(--text-primary)]">
            No conversion records found
          </p>
          <p className="mx-auto max-w-md text-sm text-[var(--text-secondary)]">
            {appliedSearch || typeFilter !== 'all'
              ? 'No conversions match your active search or tool filter.'
              : 'Run any conversion in Image to Text, Voice to Text, or Text to Voice to record it here.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/image-to-text"
              className="inline-flex h-9 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              Image to Text
            </Link>
            <Link
              to="/voice-to-text"
              className="inline-flex h-9 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              Voice to Text
            </Link>
            <Link
              to="/text-to-voice"
              className="inline-flex h-9 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              Text to Voice
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const previewText = extractPreviewText(item);
            const isDeleting = busyId === item.id;
            const detectedLanguage =
              typeof item.outputMetadata?.detectedLanguage === 'string'
                ? item.outputMetadata.detectedLanguage
                : typeof item.inputMetadata?.selectedLanguage === 'string'
                ? item.inputMetadata.selectedLanguage
                : null;
            const selectedVoice =
              typeof item.outputMetadata?.selectedVoice === 'string'
                ? item.outputMetadata.selectedVoice
                : typeof item.inputMetadata?.selectedVoice === 'string'
                ? item.inputMetadata.selectedVoice
                : null;

            return (
              <article
                key={item.id}
                className="steel-surface space-y-4 rounded-lg p-5 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2">
                      <TypeIcon type={item.conversionType} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          {formatTypeLabel(item.conversionType)}
                        </h2>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                            item.processingStatus === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : item.processingStatus === 'failed'
                              ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {item.processingStatus}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-[var(--text-muted)]">
                        {new Date(item.createdAt).toLocaleString()}
                        {item.originalFilename ? ` · ${item.originalFilename}` : ''}
                        {typeof item.processingDurationMs === 'number'
                          ? ` · ${item.processingDurationMs} ms`
                          : ''}
                        {detectedLanguage ? ` · Lang: ${detectedLanguage}` : ''}
                        {selectedVoice ? ` · Voice: ${selectedVoice}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {previewText && (
                      <button
                        type="button"
                        onClick={() => void handleCopyPreview(item.id, previewText)}
                        className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                      >
                        {copiedId === item.id ? (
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
                    )}

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleDeleteOne(item.id)}
                      aria-label="Delete conversion record"
                      className="inline-flex h-8 items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-red-500/50 hover:text-red-600 disabled:opacity-50 dark:hover:text-red-400"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {previewText && (
                  <p className="whitespace-pre-wrap rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                    {previewText}
                  </p>
                )}

                {item.errorDetails && (
                  <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {item.errorDetails}
                  </p>
                )}

                {item.files.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {item.files.map((file) =>
                      file.downloadUrl && !file.expired ? (
                        <a
                          key={file.id}
                          href={file.downloadUrl}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {file.originalFilename} ({formatBytes(file.fileSize)})
                          </span>
                        </a>
                      ) : (
                        <span
                          key={file.id}
                          className="inline-flex h-8 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-muted)]"
                        >
                          {file.originalFilename} · Expired
                        </span>
                      )
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
            <p className="font-mono text-xs text-[var(--text-muted)]">
              Page {page} of {totalPages} · {total} total record(s)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex h-9 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
