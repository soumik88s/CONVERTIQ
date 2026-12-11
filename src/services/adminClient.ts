export interface AdminUserItem {
  id: string;
  fullName: string;
  email: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended' | 'disabled';
  emailVerified: boolean;
  authProvider: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminApiLogItem {
  id: string;
  conversionId: string | null;
  apiEndpoint: string;
  httpStatus: number;
  errorCode: string | null;
  safeDiagnostics: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOverviewResponse {
  success: true;
  page: number;
  pageSize: number;
  totalPages: number;
  usersSummary: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    disabledUsers: number;
    adminUsers: number;
    activeSessions: number;
  };
  conversionsSummary: {
    totalConversions: number;
    completedConversions: number;
    failedConversions: number;
    avgDurationMs: number;
    totalUsageUnits: number;
    byType: {
      image_to_text: number;
      voice_to_text: number;
      text_to_voice: number;
    };
  };
  storageSummary: {
    totalFiles: number;
    totalBytes: number;
  };
  databaseHealth: {
    status: string;
    dialect: string;
    queryLatencyMs: number;
    pool: {
      configured: boolean;
      totalCount: number;
      idleCount: number;
      waitingCount: number;
    };
  };
  usersList: {
    total: number;
    items: AdminUserItem[];
  };
  recentApiLogs: AdminApiLogItem[];
}

const CSRF_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'CONVERTIQ-Auth',
};

export async function fetchAdminOverview(params: {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: 'all' | 'active' | 'suspended' | 'disabled';
}): Promise<AdminOverviewResponse> {
  const sp = new URLSearchParams();
  if (params.page) sp.set('page', String(params.page));
  if (params.pageSize) sp.set('pageSize', String(params.pageSize));
  if (params.q && params.q.trim()) sp.set('q', params.q.trim());
  if (params.status && params.status !== 'all') sp.set('status', params.status);

  const response = await fetch(`/api/admin/overview?${sp.toString()}`, {
    method: 'GET',
    credentials: 'include',
  });

  const data = (await response.json()) as Partial<AdminOverviewResponse> & { error?: string };
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to load admin overview.');
  }
  return data as AdminOverviewResponse;
}

export async function updateAdminUserAccount(
  userId: string,
  payload: {
    accountStatus?: 'active' | 'suspended' | 'disabled';
    role?: 'user' | 'admin';
  }
): Promise<AdminUserItem> {
  const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: CSRF_HEADERS,
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as {
    success?: boolean;
    user?: AdminUserItem;
    error?: string;
  };
  if (!response.ok || !data.success || !data.user) {
    throw new Error(data.error || 'Unable to update user account.');
  }
  return data.user;
}

export async function triggerAdminStorageCleanup(): Promise<{
  removedFiles: number;
  removedSessions: number;
  removedTokens: number;
}> {
  const response = await fetch('/api/admin/storage/cleanup', {
    method: 'POST',
    credentials: 'include',
    headers: CSRF_HEADERS,
  });

  const data = (await response.json()) as {
    success?: boolean;
    removedFiles?: number;
    removedSessions?: number;
    removedTokens?: number;
    error?: string;
  };
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to run storage cleanup.');
  }
  return {
    removedFiles: data.removedFiles ?? 0,
    removedSessions: data.removedSessions ?? 0,
    removedTokens: data.removedTokens ?? 0,
  };
}
