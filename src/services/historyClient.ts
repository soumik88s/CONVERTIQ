export type HistoryConversionType = 'image_to_text' | 'voice_to_text' | 'text_to_voice';

export interface HistoryFileItem {
  id: string;
  originalFilename: string;
  fileType: string;
  fileSize: number;
  fileRole: 'input' | 'output' | string;
  expired: boolean;
  expiresAt: string | null;
  downloadUrl: string | null;
  downloadExpiresAt: number | null;
  createdAt: string;
}

export interface ConversionHistoryItem {
  id: string;
  conversionType: HistoryConversionType;
  originalFilename: string | null;
  inputMetadata: Record<string, unknown>;
  outputMetadata: Record<string, unknown>;
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed';
  errorDetails: string | null;
  processingDurationMs: number | null;
  createdAt: string;
  files: HistoryFileItem[];
}

export interface HistoryListResponse {
  success: true;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: ConversionHistoryItem[];
}

const CSRF_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'CONVERTIQ-Auth',
};

export async function fetchConversionHistory(params: {
  type?: HistoryConversionType | 'all';
  q?: string;
  sort?: 'newest' | 'oldest';
  page?: number;
  pageSize?: number;
}): Promise<HistoryListResponse> {
  const searchParams = new URLSearchParams();
  if (params.type && params.type !== 'all') searchParams.set('type', params.type);
  if (params.q && params.q.trim()) searchParams.set('q', params.q.trim());
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.page) searchParams.set('page', String(params.page));
  if (params.pageSize) searchParams.set('pageSize', String(params.pageSize));

  const response = await fetch(`/api/history?${searchParams.toString()}`, {
    method: 'GET',
    credentials: 'include',
  });

  const data = (await response.json()) as Partial<HistoryListResponse> & { error?: string };
  if (!response.ok || !data.success || !Array.isArray(data.items)) {
    throw new Error(data.error || 'Unable to load conversion history.');
  }
  return data as HistoryListResponse;
}

export async function deleteConversionRecord(conversionId: string): Promise<void> {
  const response = await fetch(`/api/history/${encodeURIComponent(conversionId)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: CSRF_HEADERS,
  });

  const data = (await response.json().catch(() => ({}))) as { success?: boolean; error?: string };
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to delete conversion record.');
  }
}

export async function deleteAllConversionHistory(): Promise<{ deletedCount: number }> {
  const response = await fetch('/api/history', {
    method: 'DELETE',
    credentials: 'include',
    headers: CSRF_HEADERS,
    body: JSON.stringify({ confirm: true }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    deletedCount?: number;
    error?: string;
  };
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to clear conversion history.');
  }
  return { deletedCount: data.deletedCount ?? 0 };
}
