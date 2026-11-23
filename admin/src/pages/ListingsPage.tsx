import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Images,
  Loader2,
  MapPin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ListingImage } from '../components/ListingImage';
import { Pagination } from '../components/Pagination';
import { adminApi } from '../lib/api';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  resolveImageUrl,
} from '../lib/format';
import type { AdminListing, PaginationMeta, University } from '../types';

export function ListingsPage() {
  const [listings, setListings] = useState<AdminListing[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [universities, setUniversities] = useState<University[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inspecting, setInspecting] = useState<AdminListing | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [deleting, setDeleting] = useState<AdminListing | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);

  function openInspector(listing: AdminListing, photoIndex = 0) {
    setInspecting(listing);
    setActivePhotoIndex(
      Math.max(0, Math.min(photoIndex, Math.max(0, listing.images.length - 1))),
    );
  }

  useEffect(() => {
    adminApi
      .getUniversities()
      .then((res) => setUniversities(res.universities))
      .catch(() => {
        // non-blocking filter population
      });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadListings = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await adminApi.getListings({
        page,
        limit: 15,
        search: search || undefined,
        universityId: universityId || undefined,
        category: category || undefined,
      });
      setListings(res.listings);
      setCategories(res.categories);
      setPagination(res.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load listings');
    } finally {
      setLoading(false);
    }
  }, [page, search, universityId, category]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      setDeleteLoading(true);
      await adminApi.deleteListing(deleting.id, deleteReason.trim() || undefined);
      setDeleting(null);
      setDeleteReason('');
      if (inspecting?.id === deleting.id) {
        setInspecting(null);
      }
      await loadListings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete listing');
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title, description, seller, or pickup location..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          <select
            value={universityId}
            onChange={(e) => {
              setPage(1);
              setUniversityId(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="">All Universities</option>
            {universities.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => {
              setPage(1);
              setCategory(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-900 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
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
                <th className="px-5 py-3.5">Listing</th>
                <th className="px-5 py-3.5">Price</th>
                <th className="px-5 py-3.5">Category / Condition</th>
                <th className="px-5 py-3.5">Campus</th>
                <th className="px-5 py-3.5">Seller</th>
                <th className="px-5 py-3.5">Posted</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
                  </td>
                </tr>
              ) : listings.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    No listings match your current filters.
                  </td>
                </tr>
              ) : (
                listings.map((listing) => {
                  const visiblePhotos = listing.images.slice(0, 3);
                  return (
                    <tr
                      key={listing.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex shrink-0 items-center gap-1">
                            {visiblePhotos.length > 0 ? (
                              visiblePhotos.map((photoUrl, idx) => (
                                <button
                                  key={`${listing.id}-photo-${idx}`}
                                  type="button"
                                  onClick={() => openInspector(listing, idx)}
                                  title={`Inspect photo ${idx + 1} of ${listing.images.length}`}
                                  className="group relative overflow-hidden rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-slate-900"
                                >
                                  <ListingImage
                                    src={photoUrl}
                                    alt={`${listing.title} photo ${idx + 1}`}
                                    className="h-11 w-11 object-cover transition-transform group-hover:scale-105"
                                    fallbackClassName="h-11 w-11 rounded-lg border-0"
                                  />
                                </button>
                              ))
                            ) : (
                              <ListingImage
                                src={null}
                                alt={listing.title}
                                fallbackClassName="h-11 w-11 rounded-xl"
                              />
                            )}
                          </div>
                          <div className="min-w-0 max-w-xs">
                            <div className="truncate font-semibold text-slate-900">
                              {listing.title}
                            </div>
                            <div className="flex items-center gap-2 truncate text-xs text-slate-500">
                              <span>
                                #{listing.id} &middot; {listing.pickup_location}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                <Images className="h-3 w-3" />
                                {listing.images.length}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-slate-900">
                        {formatCurrency(listing.price)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <div className="text-slate-800">{listing.category}</div>
                        <div className="text-xs text-slate-500">
                          {listing.condition}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">
                        {listing.university_name}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900">
                          {listing.seller_name}
                          {listing.seller_suspended && (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                              Suspended
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {listing.seller_email}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                        {formatDate(listing.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openInspector(listing, 0)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleting(listing);
                              setDeleteReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </div>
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

      {/* Inspect Listing Drawer/Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {inspecting.title}
                </h3>
                <p className="text-xs text-slate-500">
                  Listing #{inspecting.id} &middot; Posted{' '}
                  {formatDateTime(inspecting.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              {inspecting.images.length > 0 ? (
                <div className="space-y-3">
                  <div className="relative flex h-72 w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                    <ListingImage
                      src={inspecting.images[activePhotoIndex]}
                      alt={`${inspecting.title} photo ${activePhotoIndex + 1}`}
                      className="h-full w-full object-contain"
                      fallbackClassName="h-full w-full rounded-none border-0"
                      iconClassName="h-8 w-8"
                    />

                    {inspecting.images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhotoIndex((prev) =>
                              prev === 0
                                ? inspecting.images.length - 1
                                : prev - 1,
                            )
                          }
                          aria-label="Previous photo"
                          className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-slate-800 shadow-sm transition-colors hover:bg-white"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhotoIndex((prev) =>
                              prev === inspecting.images.length - 1
                                ? 0
                                : prev + 1,
                            )
                          }
                          aria-label="Next photo"
                          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 text-slate-800 shadow-sm transition-colors hover:bg-white"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    )}

                    <div className="absolute bottom-3 left-3 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white">
                      Photo {activePhotoIndex + 1} of {inspecting.images.length}
                    </div>

                    {resolveImageUrl(inspecting.images[activePhotoIndex]) && (
                      <a
                        href={
                          resolveImageUrl(inspecting.images[activePhotoIndex])!
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-800 shadow-sm hover:bg-white"
                      >
                        Full size
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {inspecting.images.length > 1 && (
                    <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                      {inspecting.images.map((url, idx) => (
                        <button
                          key={`${url}-${idx}`}
                          type="button"
                          onClick={() => setActivePhotoIndex(idx)}
                          className={`overflow-hidden rounded-xl border-2 transition-all ${
                            idx === activePhotoIndex
                              ? 'border-slate-900 ring-2 ring-slate-900/15'
                              : 'border-slate-200 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <ListingImage
                            src={url}
                            alt={`${inspecting.title} thumbnail ${idx + 1}`}
                            className="h-16 w-16 object-cover"
                            fallbackClassName="h-16 w-16 rounded-lg border-0"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
                  <Images className="mb-1.5 h-6 w-6 text-slate-400" />
                  No photos uploaded for this listing.
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500">Price</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {formatCurrency(inspecting.price)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Category</div>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {inspecting.category}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Condition</div>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {inspecting.condition}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Campus</div>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {inspecting.university_name}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Description
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {inspecting.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-sm">
                <div>
                  <div className="font-medium text-slate-900">
                    Seller: {inspecting.seller_name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {inspecting.seller_email}
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  {inspecting.pickup_location}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleting(inspecting);
                  setDeleteReason('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                Remove Listing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Remove listing?
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              This will permanently delete{' '}
              <span className="font-semibold text-slate-900">
                "{deleting.title}"
              </span>{' '}
              and any associated images or conversations. This action is logged
              in the audit trail.
            </p>

            <div className="mt-4">
              <label
                htmlFor="delete-reason"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Moderation reason (optional)
              </label>
              <input
                id="delete-reason"
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g., Prohibited item, spam, duplicate post"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setDeleting(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleteLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete Listing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
