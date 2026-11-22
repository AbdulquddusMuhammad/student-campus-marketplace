export type UserRole = 'student' | 'moderator' | 'admin';

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  is_suspended: boolean;
  created_at: string;
}

export interface ManagedUser extends AdminUser {
  listing_count: number;
}

export interface AdminListing {
  id: number;
  seller_id: number;
  university_id: number;
  title: string;
  description: string;
  price: string | number;
  category: string;
  condition: string;
  pickup_location: string;
  created_at: string;
  seller_name: string;
  seller_email: string;
  seller_suspended: boolean;
  university_name: string;
  images: string[];
}

export interface University {
  id: number;
  name: string;
  created_at: string;
  listing_count: number;
}

export interface AuditLogEntry {
  id: number;
  action: string;
  target_type: string;
  target_id: number | null;
  details: Record<string, unknown>;
  created_at: string;
  admin_name: string;
  admin_email: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface DashboardStatsResponse {
  status: 'ok';
  overview: {
    totalUsers: number;
    suspendedUsers: number;
    staffUsers: number;
    totalListings: number;
    totalInventoryValue: number;
    totalUniversities: number;
    totalConversations: number;
    totalMessages: number;
    newUsers7d: number;
    newListings7d: number;
  };
  listingsByUniversity: Array<{
    id: number;
    name: string;
    listing_count: number;
  }>;
  listingsByCategory: Array<{
    category: string;
    count: number;
  }>;
  recentListings: Array<{
    id: number;
    title: string;
    price: string | number;
    category: string;
    condition: string;
    created_at: string;
    seller_name: string;
    university_name: string;
    thumbnail_url: string | null;
  }>;
  recentUsers: Array<{
    id: number;
    name: string;
    email: string;
    role: UserRole;
    is_suspended: boolean;
    created_at: string;
  }>;
  activitySeries: Array<{
    day: string;
    users: number;
    listings: number;
  }>;
}
