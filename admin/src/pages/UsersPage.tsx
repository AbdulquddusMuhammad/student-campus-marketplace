import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Loader2,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { Pagination } from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { adminApi } from '../lib/api';
import { formatDate, getInitials } from '../lib/format';
import type { ManagedUser, PaginationMeta, UserRole } from '../types';

export function UsersPage() {
  const { user: currentAdmin } = useAuth();
  const isSuperAdmin = currentAdmin?.role === 'admin';

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  const [suspendTarget, setSuspendTarget] = useState<ManagedUser | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await adminApi.getUsers({
        page,
        limit: 20,
        search: search || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
      });
      setUsers(res.users);
      setPagination(res.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleToggleSuspend() {
    if (!suspendTarget) return;
    try {
      setBusyUserId(suspendTarget.id);
      setError('');
      await adminApi.setUserSuspended(
        suspendTarget.id,
        !suspendTarget.is_suspended,
        suspendReason.trim() || undefined,
      );
      setSuspendTarget(null);
      setSuspendReason('');
      await loadUsers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not update user status',
      );
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRoleChange(target: ManagedUser, nextRole: UserRole) {
    if (nextRole === target.role) return;
    try {
      setBusyUserId(target.id);
      setError('');
      await adminApi.setUserRole(target.id, nextRole);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role');
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search students by name, email, or phone..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setRoleFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="">All Roles</option>
            <option value="student">Students</option>
            <option value="moderator">Moderators</option>
            <option value="admin">Admins</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Listings</th>
                <th className="px-5 py-3.5">Joined</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentAdmin?.id;
                  const isBusy = busyUserId === u.id;
                  return (
                    <tr
                      key={u.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900/5 text-xs font-semibold text-slate-700">
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                              <span className="truncate">{u.name}</span>
                              {isSelf && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="truncate text-xs text-slate-500">
                              {u.email}
                              {u.phone ? ` · ${u.phone}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5">
                        {isSuperAdmin && !isSelf ? (
                          <select
                            disabled={isBusy}
                            value={u.role}
                            onChange={(e) =>
                              void handleRoleChange(u, e.target.value as UserRole)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none disabled:opacity-50"
                          >
                            <option value="student">Student</option>
                            <option value="moderator">Moderator</option>
                            <option value="admin">Admin</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                              u.role === 'admin'
                                ? 'bg-slate-900 text-white'
                                : u.role === 'moderator'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {u.role}
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5">
                        {u.is_suspended ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                            <ShieldAlert className="h-3 w-3" />
                            Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Active
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-700">
                        {u.listing_count}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                        {formatDate(u.created_at)}
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        {!isSelf &&
                        !(u.role === 'admin' && !isSuperAdmin) ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setSuspendTarget(u);
                              setSuspendReason('');
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                              u.is_suspended
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                            }`}
                          >
                            {u.is_suspended ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Restore
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" />
                                Suspend
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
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

      {/* Suspend / Restore Modal */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              {suspendTarget.is_suspended
                ? 'Restore student account?'
                : 'Suspend student account?'}
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              {suspendTarget.is_suspended
                ? `Restoring ${suspendTarget.name} (${suspendTarget.email}) will allow them to sign back into the app.`
                : `Suspending ${suspendTarget.name} (${suspendTarget.email}) will immediately block them from logging in or refreshing their session.`}
            </p>

            <div className="mt-4">
              <label
                htmlFor="suspend-reason"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Reason (logged in audit trail)
              </label>
              <input
                id="suspend-reason"
                type="text"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="e.g., Repeated scam reports / appeal approved"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busyUserId === suspendTarget.id}
                onClick={() => setSuspendTarget(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUserId === suspendTarget.id}
                onClick={() => void handleToggleSuspend()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  suspendTarget.is_suspended
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {busyUserId === suspendTarget.id && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                {suspendTarget.is_suspended
                  ? 'Restore Account'
                  : 'Suspend Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
