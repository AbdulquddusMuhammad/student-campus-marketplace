import type {
  AdminListing,
  AdminUser,
  AuditLogEntry,
  DashboardStatsResponse,
  ManagedUser,
  PaginationMeta,
  University,
  UserRole,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getApiBase() {
  return API_BASE;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string };
    if (data?.message) return data.message;
  } catch {
    // ignore non-json error response
  }
  return `Request failed (${res.status})`;
}

export async function refreshAdminSession(): Promise<{
  accessToken: string;
  user: AdminUser;
} | null> {
  try {
    const res = await fetch(`${API_BASE}/api/admin/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });

    if (!res.ok) {
      accessToken = null;
      return null;
    }

    const data = (await res.json()) as {
      accessToken: string;
      user: AdminUser;
    };
    accessToken = data.accessToken;
    return data;
  } catch {
    return null;
  }
}

async function refreshTokenDeduped(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshAdminSession()
      .then((res) => res?.accessToken ?? null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401) {
    const nextToken = await refreshTokenDeduped();
    if (nextToken) {
      return request<T>(path, options, false);
    }
  }

  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }

  return (await res.json()) as T;
}

export const adminApi = {
  async login(email: string, password: string) {
    const data = await request<{
      status: 'ok';
      accessToken: string;
      user: AdminUser;
    }>(
      '/api/admin/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      false,
    );
    accessToken = data.accessToken;
    return data;
  },

  async logout() {
    try {
      await request('/api/admin/auth/logout', { method: 'POST' }, false);
    } finally {
      accessToken = null;
    }
  },

  getStats() {
    return request<DashboardStatsResponse>('/api/admin/stats');
  },

  getListings(params: {
    page?: number;
    limit?: number;
    search?: string;
    universityId?: string;
    category?: string;
  }) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search) qs.set('search', params.search);
    if (params.universityId) qs.set('universityId', params.universityId);
    if (params.category) qs.set('category', params.category);

    return request<{
      status: 'ok';
      listings: AdminListing[];
      categories: string[];
      pagination: PaginationMeta;
    }>(`/api/admin/listings?${qs.toString()}`);
  },

  deleteListing(listingId: number, reason?: string) {
    return request<{ status: 'ok'; message: string }>(
      `/api/admin/listings/${listingId}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ reason }),
      },
    );
  },

  getUsers(params: {
    page?: number;
    limit?: number;
    search?: string;
    role?: string;
    status?: string;
  }) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search) qs.set('search', params.search);
    if (params.role) qs.set('role', params.role);
    if (params.status) qs.set('status', params.status);

    return request<{
      status: 'ok';
      users: ManagedUser[];
      pagination: PaginationMeta;
    }>(`/api/admin/users?${qs.toString()}`);
  },

  setUserSuspended(userId: number, isSuspended: boolean, reason?: string) {
    return request<{ status: 'ok'; user: AdminUser }>(
      `/api/admin/users/${userId}/suspend`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isSuspended, reason }),
      },
    );
  },

  setUserRole(userId: number, role: UserRole) {
    return request<{ status: 'ok'; user: AdminUser }>(
      `/api/admin/users/${userId}/role`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      },
    );
  },

  getUniversities() {
    return request<{ status: 'ok'; universities: University[] }>(
      '/api/admin/universities',
    );
  },

  createUniversity(name: string) {
    return request<{ status: 'ok'; university: University }>(
      '/api/admin/universities',
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      },
    );
  },

  updateUniversity(universityId: number, name: string) {
    return request<{ status: 'ok'; university: University }>(
      `/api/admin/universities/${universityId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      },
    );
  },

  deleteUniversity(universityId: number) {
    return request<{ status: 'ok'; message: string }>(
      `/api/admin/universities/${universityId}`,
      {
        method: 'DELETE',
      },
    );
  },

  getAuditLogs(params: { page?: number; limit?: number }) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));

    return request<{
      status: 'ok';
      logs: AuditLogEntry[];
      pagination: PaginationMeta;
    }>(`/api/admin/audit-logs?${qs.toString()}`);
  },
};
