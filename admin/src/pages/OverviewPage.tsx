import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { adminApi } from '../lib/api';
import { formatCurrency, formatDate, resolveImageUrl } from '../lib/format';
import type { DashboardStatsResponse } from '../types';

export function OverviewPage() {
  const [data, setData] = useState<DashboardStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadStats = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await adminApi.getStats();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stats');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        <div className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-4 w-4" />
          Could not load overview
        </div>
        <p className="mt-1">{error}</p>
        <button
          type="button"
          onClick={() => void loadStats()}
          className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { overview, listingsByUniversity, listingsByCategory, activitySeries } =
    data;

  const maxUniCount = Math.max(
    1,
    ...listingsByUniversity.map((u) => u.listing_count),
  );
  const maxActivity = Math.max(
    1,
    ...activitySeries.map((d) => Math.max(d.listings, d.users)),
  );

  const statCards = [
    {
      label: 'Total Users',
      value: overview.totalUsers.toLocaleString(),
      sub:
        overview.suspendedUsers > 0
          ? `${overview.newUsers7d} new (7d) · ${overview.suspendedUsers} suspended`
          : `+${overview.newUsers7d} in last 7 days`,
      icon: Users,
      accent: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Active Listings',
      value: overview.totalListings.toLocaleString(),
      sub: `+${overview.newListings7d} in last 7 days · ${formatCurrency(overview.totalInventoryValue)} total`,
      icon: ShoppingBag,
      accent: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Universities',
      value: overview.totalUniversities.toLocaleString(),
      sub: `${overview.staffUsers} staff accounts active`,
      icon: Building2,
      accent: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Conversations',
      value: overview.totalConversations.toLocaleString(),
      sub: `${overview.totalMessages.toLocaleString()} total messages sent`,
      icon: MessageSquare,
      accent: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">
            Live snapshot of students, listings, campuses, and moderation health.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStats()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">
                  {card.label}
                </span>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.accent}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                {card.value}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* 14-day Activity + University Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                14-Day Activity
              </h2>
              <p className="text-xs text-slate-500">
                Daily new listings and student signups
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-900" />
                Listings
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-500" />
                Users
              </span>
            </div>
          </div>

          <div className="mt-6 flex h-44 items-end gap-2">
            {activitySeries.map((point) => {
              const listingPct = Math.round((point.listings / maxActivity) * 100);
              const userPct = Math.round((point.users / maxActivity) * 100);
              const shortDay = point.day.slice(5);
              return (
                <div
                  key={point.day}
                  className="group flex flex-1 flex-col items-center gap-1.5"
                  title={`${point.day}: ${point.listings} listings, ${point.users} users`}
                >
                  <div className="flex h-36 w-full items-end justify-center gap-1">
                    <div
                      className="w-2.5 rounded-t-sm bg-slate-900 transition-all group-hover:bg-slate-700"
                      style={{
                        height: `${Math.max(point.listings > 0 ? 8 : 2, listingPct)}%`,
                      }}
                    />
                    <div
                      className="w-2.5 rounded-t-sm bg-sky-500 transition-all group-hover:bg-sky-400"
                      style={{
                        height: `${Math.max(point.users > 0 ? 8 : 2, userPct)}%`,
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{shortDay}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Listings by Campus
            </h2>
            <Link
              to="/universities"
              className="text-xs font-medium text-sky-600 hover:text-sky-700"
            >
              Manage
            </Link>
          </div>
          <div className="mt-4 space-y-3.5">
            {listingsByUniversity.length === 0 ? (
              <p className="text-sm text-slate-500">No universities added yet.</p>
            ) : (
              listingsByUniversity.map((uni) => {
                const pct = Math.round((uni.listing_count / maxUniCount) * 100);
                return (
                  <div key={uni.id}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate pr-2 font-medium text-slate-700">
                        {uni.name}
                      </span>
                      <span className="shrink-0 font-semibold text-slate-900">
                        {uni.listing_count}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-slate-900"
                        style={{ width: `${Math.max(uni.listing_count > 0 ? 6 : 0, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {listingsByCategory.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Top Categories
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {listingsByCategory.slice(0, 8).map((cat) => (
                  <span
                    key={cat.category}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {cat.category}
                    <span className="text-slate-400">({cat.count})</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Listings + Recent Users */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Listings
            </h2>
            <Link
              to="/listings"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentListings.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">No listings yet.</p>
            ) : (
              data.recentListings.map((item) => {
                const thumb = resolveImageUrl(item.thumbnail_url);
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-3.5 px-5 py-3.5"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.title}
                        className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <ShoppingBag className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-900">
                        {item.title}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {item.seller_name} &middot; {item.university_name}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-slate-900">
                        {formatCurrency(item.price)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatDate(item.created_at)}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Signups
            </h2>
            <Link
              to="/users"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentUsers.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">No users yet.</p>
            ) : (
              data.recentUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900">
                      {u.name}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {u.email}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                        u.role === 'admin'
                          ? 'bg-slate-900 text-white'
                          : u.role === 'moderator'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {u.role}
                    </span>
                    <span className="text-xs text-slate-400">
                      {formatDate(u.created_at)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
