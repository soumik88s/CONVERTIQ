import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Database,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { StatusBanner } from '../components/StatusBanner';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import {
  fetchAdminOverview,
  triggerAdminStorageCleanup,
  updateAdminUserAccount,
  type AdminOverviewResponse,
} from '../services/adminClient';
import { formatBytes } from '../utils/format';

export function AdminPage() {
  usePageMeta({
    title: 'Admin Console — CONVERTIQ',
    description:
      'Administrator operations console for user governance, conversion metrics, API diagnostics, and storage maintenance.',
  });

  const searchId = useId();
  const statusSelectId = useId();
  const { user: currentUser } = useAuth();

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'disabled'>('all');
  const [page, setPage] = useState(1);

  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [cleanupBusy, setCleanupBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview({
        page,
        pageSize: 15,
        q: appliedSearch,
        status: statusFilter,
      });
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [page, appliedSearch, statusFilter]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleUserChange = async (
    targetUserId: string,
    payload: { accountStatus?: 'active' | 'suspended' | 'disabled'; role?: 'user' | 'admin' }
  ) => {
    setUpdatingUserId(targetUserId);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await updateAdminUserAccount(targetUserId, payload);
      setStatusMessage(
        `Updated ${updated.email}: status=${updated.accountStatus}, role=${updated.role}.`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user account.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleCleanup = async () => {
    setCleanupBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await triggerAdminStorageCleanup();
      setStatusMessage(
        `Cleanup complete: removed ${res.removedFiles} expired file(s), ${res.removedSessions} expired session(s), and ${res.removedTokens} expired token(s).`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Storage cleanup failed.');
    } finally {
      setCleanupBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
            Role-Protected Operations Console
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            System Administration
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
            Manage user accounts, inspect PostgreSQL conversion telemetry, monitor API diagnostics,
            and run private storage retention cleanups.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCleanup()}
            disabled={cleanupBusy}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent-surface)] px-4 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-surface-hover)] disabled:opacity-50"
          >
            {cleanupBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Run Expired Cleanup</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6">
          <StatusBanner variant="error" title="Admin Operation Error" message={error} />
        </div>
      )}

      {statusMessage && (
        <div className="mb-6">
          <StatusBanner variant="success" title="Admin Operation Complete" message={statusMessage} />
        </div>
      )}

      {overview && (
        <div className="space-y-8">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="steel-surface space-y-2 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Users &amp; Sessions</span>
                <Users className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                {overview.usersSummary.totalUsers}
              </p>
              <p className="font-mono text-xs text-[var(--text-secondary)]">
                {overview.usersSummary.activeUsers} active · {overview.usersSummary.activeSessions}{' '}
                sessions
              </p>
            </div>

            <div className="steel-surface space-y-2 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Conversions</span>
                <Activity className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                {overview.conversionsSummary.totalConversions}
              </p>
              <p className="font-mono text-xs text-[var(--text-secondary)]">
                {overview.conversionsSummary.completedConversions} ok ·{' '}
                {overview.conversionsSummary.failedConversions} failed ·{' '}
                {overview.conversionsSummary.avgDurationMs} ms avg
              </p>
            </div>

            <div className="steel-surface space-y-2 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Private Storage</span>
                <HardDrive className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                {overview.storageSummary.totalFiles} files
              </p>
              <p className="font-mono text-xs text-[var(--text-secondary)]">
                {formatBytes(overview.storageSummary.totalBytes)} ·{' '}
                {overview.conversionsSummary.totalUsageUnits} usage units
              </p>
            </div>

            <div className="steel-surface space-y-2 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Database Pool</span>
                <Database className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                {overview.databaseHealth.queryLatencyMs} ms
              </p>
              <p className="font-mono text-xs text-[var(--text-secondary)]">
                {overview.databaseHealth.status} · pool {overview.databaseHealth.pool.idleCount}/
                {overview.databaseHealth.pool.totalCount} idle
              </p>
            </div>
          </div>

          {/* User Management Table */}
          <section aria-labelledby="admin-users-heading" className="steel-surface space-y-5 rounded-lg p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <h2
                id="admin-users-heading"
                className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]"
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>User Account Management ({overview.usersList.total})</span>
              </h2>

              <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2">
                <label htmlFor={searchId} className="sr-only">
                  Search users
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id={searchId}
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Filter name or email..."
                    className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <label htmlFor={statusSelectId} className="sr-only">
                  Status filter
                </label>
                <select
                  id={statusSelectId}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | 'active' | 'suspended' | 'disabled');
                    setPage(1);
                  }}
                  className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="disabled">Disabled</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex h-9 items-center rounded-md bg-[var(--accent-surface)] px-3 text-xs font-semibold text-[var(--accent-text)]"
                >
                  Filter
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-mono uppercase text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Provider</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Account Status</th>
                    <th className="py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {overview.usersList.items.map((item) => {
                    const isSelf = item.id === currentUser?.uid;
                    const busy = updatingUserId === item.id;
                    return (
                      <tr key={item.id} className="align-middle">
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {item.fullName} {isSelf ? '(You)' : ''}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {item.email} {item.emailVerified ? '· verified' : '· unverified'}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-[var(--text-secondary)]">
                          {item.authProvider}
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            aria-label={`Role for ${item.email}`}
                            value={item.role}
                            disabled={busy || isSelf}
                            onChange={(e) =>
                              void handleUserChange(item.id, {
                                role: e.target.value as 'user' | 'admin',
                              })
                            }
                            className="h-8 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] disabled:opacity-50"
                          >
                            <option value="user">user</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            aria-label={`Account status for ${item.email}`}
                            value={item.accountStatus}
                            disabled={busy || isSelf}
                            onChange={(e) =>
                              void handleUserChange(item.id, {
                                accountStatus: e.target.value as 'active' | 'suspended' | 'disabled',
                              })
                            }
                            className="h-8 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] disabled:opacity-50"
                          >
                            <option value="active">active</option>
                            <option value="suspended">suspended</option>
                            <option value="disabled">disabled</option>
                          </select>
                        </td>
                        <td className="py-3 font-mono text-[11px] text-[var(--text-muted)]">
                          {new Date(item.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Page {overview.page} of {overview.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={page >= overview.totalPages || loading}
                  onClick={() => setPage((p) => Math.min(overview.totalPages, p + 1))}
                  className="inline-flex h-8 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          {/* Recent API Diagnostics */}
          <section aria-labelledby="admin-logs-heading" className="steel-surface space-y-4 rounded-lg p-6">
            <h2 id="admin-logs-heading" className="text-base font-bold text-[var(--text-primary)]">
              Recent API Logs &amp; Safe Diagnostics
            </h2>
            {overview.recentApiLogs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No API logs recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] font-mono uppercase text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Timestamp</th>
                      <th className="py-2 pr-4">Endpoint</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Error Code</th>
                      <th className="py-2">Safe Diagnostics</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {overview.recentApiLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 font-mono text-[11px] text-[var(--text-muted)]">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[var(--text-primary)]">
                          {log.apiEndpoint}
                        </td>
                        <td className="py-2.5 pr-4 font-mono">
                          <span
                            className={
                              log.httpStatus >= 400
                                ? 'font-semibold text-red-600 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {log.httpStatus}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[var(--text-secondary)]">
                          {log.errorCode || '—'}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                          {JSON.stringify(log.safeDiagnostics)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
