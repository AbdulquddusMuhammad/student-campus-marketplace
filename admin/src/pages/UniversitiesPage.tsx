import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { adminApi } from '../lib/api';
import { formatDate } from '../lib/format';
import type { University } from '../types';

export function UniversitiesPage() {
  const [universities, setUniversities] = useState<University[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadUniversities = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await adminApi.getUniversities();
      setUniversities(res.universities);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load universities',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUniversities();
  }, [loadUniversities]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      setCreating(true);
      setError('');
      await adminApi.createUniversity(newName.trim());
      setNewName('');
      await loadUniversities();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add university',
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(universityId: number) {
    if (!editingName.trim()) return;
    try {
      setSavingId(universityId);
      setError('');
      await adminApi.updateUniversity(universityId, editingName.trim());
      setEditingId(null);
      setEditingName('');
      await loadUniversities();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update university',
      );
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(uni: University) {
    if (uni.listing_count > 0) return;
    const confirmed = window.confirm(
      `Delete "${uni.name}"? This cannot be undone.`,
    );
    if (!confirmed) return;

    try {
      setSavingId(uni.id);
      setError('');
      await adminApi.deleteUniversity(uni.id);
      await loadUniversities();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete university',
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Add University Form */}
      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <label
            htmlFor="university-name"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Add a new campus / university
          </label>
          <input
            id="university-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g., State University Main Campus"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={creating || !newName.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {creating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          Add University
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Universities Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">ID</th>
                <th className="px-5 py-3.5">University Name</th>
                <th className="px-5 py-3.5">Active Listings</th>
                <th className="px-5 py-3.5">Created</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
                  </td>
                </tr>
              ) : universities.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    No universities configured yet. Add one above so students can
                    post listings.
                  </td>
                </tr>
              ) : (
                universities.map((uni) => {
                  const isEditing = editingId === uni.id;
                  const isBusy = savingId === uni.id;
                  return (
                    <tr
                      key={uni.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-slate-500">
                        #{uni.id}
                      </td>
                      <td className="px-5 py-3.5">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void handleSaveEdit(uni.id);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                            className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
                          />
                        ) : (
                          <div className="flex items-center gap-2.5 font-medium text-slate-900">
                            <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                            {uni.name}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {uni.listing_count}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                        {formatDate(uni.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveEdit(uni.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <X className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingId(uni.id);
                                setEditingName(uni.name);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Rename
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || uni.listing_count > 0}
                              title={
                                uni.listing_count > 0
                                  ? 'Remove listings in this university before deleting it'
                                  : 'Delete university'
                              }
                              onClick={() => void handleDelete(uni)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
