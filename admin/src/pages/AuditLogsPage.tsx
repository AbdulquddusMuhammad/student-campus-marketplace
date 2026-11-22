import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Pagination } from '../components/Pagination';
import { adminApi } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { AuditLogEntry, PaginationMeta } from '../types';

const ACTION_BADGE_STYLES: Record<string, string> = {
  DELETE_LISTING: 'bg-red-50 text-red-700 border-red-200',
  SUSPEND_USER: 'bg-red-50 text-red-700 border-red-200',
  UNSUSPEND_USER: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UPDATE_USER_ROLE: 'bg-amber-50 text-amber-800 border-amber-200',
  CREATE_UNIVERSITY: 'bg-sky-50 text-sky-700 border-sky-200',
  UPDATE_UNIVERSITY: 'bg-sky-50 text-sky-700 border-sky-200',
  DELETE_UNIVERSITY: 'bg-red-50 text-red-700 border-red-200',
  ADMIN_LOGIN: 'bg-slate-100 text-slate-700 border-slate-200',
};

function formatDetails(details: Record<string, unknown>): string {
  const entries = Object.entries(details).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  );
  if (entries.length === 0) return '—';
  return entries.map(([key, value]) => `${key}: ${String(value)}`).join(' · ');
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await adminApi.getAuditLogs({ page, limit: 25 });
      setLogs(res.logs);
      setPagination(res.pagination);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load audit logs',
      );
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Immutable log of sign-ins, listing removals, user suspensions, and
          campus changes.
        </p>
        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5">Staff Member</th>
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Target</th>
                <th className="px-5 py-3.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    No audit events recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const badgeStyle =
                    ACTION_BADGE_STYLES[entry.action] ??
                    'bg-slate-100 text-slate-700 border-slate-200';
                  return (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                        {formatDateTime(entry.created_at)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">
                          {entry.admin_name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {entry.admin_email}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
                        >
                          {entry.action.replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-slate-600">
                        {entry.target_type}
                        {entry.target_id !== null ? ` #${entry.target_id}` : ''}
                      </td>
                      <td className="max-w-md truncate px-5 py-3.5 text-xs text-slate-600">
                        {formatDetails(entry.details)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination pagination={pagination} onPageChange={setPage} />
      </div>
    </div>
  );
}
