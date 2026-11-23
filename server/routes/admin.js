const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const pool = require('../db');
const requireAuth = require('../middleware/auth');
const {
  requireAdmin,
  requireSuperAdmin,
} = require('../middleware/requireAdmin');

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not configured');
}

const ACCESS_TOKEN_EXPIRES_IN = '15m';
const REFRESH_TOKEN_EXPIRES_IN = '7d';
const REFRESH_COOKIE_NAME = 'admin_refresh_token';
const STAFF_ROLES = new Set(['admin', 'moderator']);
const VALID_ROLES = new Set(['student', 'moderator', 'admin']);

function createAccessToken(userId, role) {
  return jwt.sign(
    {
      userId,
      role,
      type: 'access',
    },
    JWT_SECRET,
    {
      expiresIn: ACCESS_TOKEN_EXPIRES_IN,
    },
  );
}

function createRefreshToken(userId) {
  return jwt.sign(
    {
      userId,
      type: 'admin_refresh',
    },
    JWT_SECRET,
    {
      expiresIn: REFRESH_TOKEN_EXPIRES_IN,
    },
  );
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

function getRefreshCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/admin/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

async function logAudit(adminId, action, targetType, targetId, details = {}) {
  try {
    await pool.query(
      `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [adminId, action, targetType, targetId ?? null, JSON.stringify(details)],
    );
  } catch (error) {
    console.error('Audit log write failed:', error);
  }
}

async function safeCountTable(tableName) {
  try {
    const result = await pool.query(`SELECT COUNT(*)::int AS count FROM ${tableName}`);
    return result.rows[0]?.count ?? 0;
  } catch (error) {
    if (error && error.code === '42P01') {
      return 0;
    }
    throw error;
  }
}

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(String(query.limit || '20'), 10) || 20),
  );
  return { page, limit, offset: (page - 1) * limit };
}

/* ============================================================================
 * Admin Authentication (HttpOnly refresh cookie + short-lived access token)
 * ========================================================================== */

router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: 'error',
        message: 'Email and password are required',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const result = await pool.query(
      `SELECT id, name, email, phone, role, is_suspended, password_hash, created_at
       FROM users
       WHERE email = $1`,
      [normalizedEmail],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    const user = result.rows[0];

    if (!user.password_hash) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
      });
    }

    if (user.is_suspended) {
      return res.status(403).json({
        status: 'error',
        message: 'This account has been suspended',
      });
    }

    if (!STAFF_ROLES.has(user.role)) {
      return res.status(403).json({
        status: 'error',
        message: 'This account does not have admin access',
      });
    }

    const accessToken = createAccessToken(user.id, user.role);
    const refreshToken = createRefreshToken(user.id);

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());

    delete user.password_hash;

    await logAudit(user.id, 'ADMIN_LOGIN', 'user', user.id, {
      email: user.email,
    });

    res.json({
      status: 'ok',
      accessToken,
      user,
    });
  } catch (error) {
    console.error('Admin login error:', error);

    if (error && error.code === '42703') {
      return res.status(500).json({
        status: 'error',
        message:
          'Admin database columns are missing. Run `npm run admin:setup` in server/.',
      });
    }

    res.status(500).json({
      status: 'error',
      message: 'Could not log in',
    });
  }
});

router.post('/auth/refresh', async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const refreshToken = cookies[REFRESH_COOKIE_NAME];

    if (!refreshToken) {
      return res.status(401).json({
        status: 'error',
        message: 'No active admin session',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, JWT_SECRET);
    } catch {
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/admin/auth' });
      return res.status(401).json({
        status: 'error',
        message: 'Admin session expired',
      });
    }

    if (decoded.type !== 'admin_refresh') {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid session token',
      });
    }

    const result = await pool.query(
      `SELECT id, name, email, phone, role, is_suspended, created_at
       FROM users
       WHERE id = $1`,
      [decoded.userId],
    );

    if (result.rows.length === 0) {
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/admin/auth' });
      return res.status(401).json({
        status: 'error',
        message: 'Account no longer exists',
      });
    }

    const user = result.rows[0];

    if (user.is_suspended || !STAFF_ROLES.has(user.role)) {
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/admin/auth' });
      return res.status(403).json({
        status: 'error',
        message: 'Admin access revoked',
      });
    }

    const accessToken = createAccessToken(user.id, user.role);
    const nextRefreshToken = createRefreshToken(user.id);

    res.cookie(REFRESH_COOKIE_NAME, nextRefreshToken, getRefreshCookieOptions());

    res.json({
      status: 'ok',
      accessToken,
      user,
    });
  } catch (error) {
    console.error('Admin refresh error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Could not refresh admin session',
    });
  }
});

router.post('/auth/logout', (req, res) => {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    ...getRefreshCookieOptions(),
    maxAge: 0,
  });

  res.json({
    status: 'ok',
    message: 'Logged out',
  });
});

/* ============================================================================
 * Protected Admin Routes
 * ========================================================================== */

router.use(requireAuth, requireAdmin);

router.get('/me', (req, res) => {
  res.json({
    status: 'ok',
    user: req.adminUser,
  });
});

/* ---- Dashboard Overview Stats ---- */
router.get('/stats', async (req, res) => {
  try {
    const [
      countsResult,
      listingsByUniResult,
      listingsByCategoryResult,
      recentListingsResult,
      recentUsersResult,
      activityResult,
      totalConversations,
      totalMessages,
    ] = await Promise.all([
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM users) AS total_users,
          (SELECT COUNT(*)::int FROM users WHERE is_suspended = TRUE) AS suspended_users,
          (SELECT COUNT(*)::int FROM users WHERE role IN ('admin', 'moderator')) AS staff_users,
          (SELECT COUNT(*)::int FROM listings) AS total_listings,
          (SELECT COALESCE(SUM(price), 0)::numeric(14,2) FROM listings) AS total_inventory_value,
          (SELECT COUNT(*)::int FROM universities) AS total_universities,
          (SELECT COUNT(*)::int FROM users WHERE created_at >= NOW() - INTERVAL '7 days') AS new_users_7d,
          (SELECT COUNT(*)::int FROM listings WHERE created_at >= NOW() - INTERVAL '7 days') AS new_listings_7d
      `),
      pool.query(`
        SELECT
          universities.id,
          universities.name,
          COUNT(listings.id)::int AS listing_count
        FROM universities
        LEFT JOIN listings ON listings.university_id = universities.id
        GROUP BY universities.id, universities.name
        ORDER BY listing_count DESC, universities.name ASC
        LIMIT 8
      `),
      pool.query(`
        SELECT
          category,
          COUNT(*)::int AS count
        FROM listings
        GROUP BY category
        ORDER BY count DESC, category ASC
      `),
      pool.query(`
        SELECT
          listings.id,
          listings.title,
          listings.price,
          listings.category,
          listings.condition,
          listings.created_at,
          users.name AS seller_name,
          universities.name AS university_name,
          (
            SELECT image_url
            FROM listing_images
            WHERE listing_images.listing_id = listings.id
            ORDER BY id ASC
            LIMIT 1
          ) AS thumbnail_url
        FROM listings
        JOIN users ON listings.seller_id = users.id
        JOIN universities ON listings.university_id = universities.id
        ORDER BY listings.created_at DESC
        LIMIT 6
      `),
      pool.query(`
        SELECT id, name, email, role, is_suspended, created_at
        FROM users
        ORDER BY created_at DESC
        LIMIT 6
      `),
      pool.query(`
        WITH days AS (
          SELECT generate_series(
            CURRENT_DATE - INTERVAL '13 days',
            CURRENT_DATE,
            INTERVAL '1 day'
          )::date AS day
        )
        SELECT
          TO_CHAR(days.day, 'YYYY-MM-DD') AS day,
          COALESCE(u.count, 0)::int AS users,
          COALESCE(l.count, 0)::int AS listings
        FROM days
        LEFT JOIN (
          SELECT DATE(created_at) AS day, COUNT(*) AS count
          FROM users
          WHERE created_at >= CURRENT_DATE - INTERVAL '13 days'
          GROUP BY DATE(created_at)
        ) u ON u.day = days.day
        LEFT JOIN (
          SELECT DATE(created_at) AS day, COUNT(*) AS count
          FROM listings
          WHERE created_at >= CURRENT_DATE - INTERVAL '13 days'
          GROUP BY DATE(created_at)
        ) l ON l.day = days.day
        ORDER BY days.day ASC
      `),
      safeCountTable('conversations'),
      safeCountTable('messages'),
    ]);

    const c = countsResult.rows[0];

    res.json({
      status: 'ok',
      overview: {
        totalUsers: c.total_users,
        suspendedUsers: c.suspended_users,
        staffUsers: c.staff_users,
        totalListings: c.total_listings,
        totalInventoryValue: Number(c.total_inventory_value || 0),
        totalUniversities: c.total_universities,
        totalConversations,
        totalMessages,
        newUsers7d: c.new_users_7d,
        newListings7d: c.new_listings_7d,
      },
      listingsByUniversity: listingsByUniResult.rows,
      listingsByCategory: listingsByCategoryResult.rows,
      recentListings: recentListingsResult.rows,
      recentUsers: recentUsersResult.rows,
      activitySeries: activityResult.rows,
    });
  } catch (error) {
    console.error('Admin stats error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to load dashboard stats',
    });
  }
});

/* ---- Listings Moderation ---- */
router.get('/listings', async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const search = String(req.query.search || '').trim();
    const universityId = req.query.universityId
      ? Number.parseInt(String(req.query.universityId), 10)
      : null;
    const category = String(req.query.category || '').trim();

    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(listings.title ILIKE $${idx} OR listings.description ILIKE $${idx} OR users.name ILIKE $${idx} OR users.email ILIKE $${idx} OR listings.pickup_location ILIKE $${idx})`,
      );
    }

    if (universityId && !Number.isNaN(universityId)) {
      params.push(universityId);
      conditions.push(`listings.university_id = $${params.length}`);
    }

    if (category) {
      params.push(category);
      conditions.push(`listings.category = $${params.length}`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countQuery = `
      SELECT COUNT(*)::int AS total
      FROM listings
      JOIN users ON listings.seller_id = users.id
      JOIN universities ON listings.university_id = universities.id
      ${whereClause}
    `;

    const dataParams = [...params, limit, offset];
    const dataQuery = `
      SELECT
        listings.id,
        listings.seller_id,
        listings.university_id,
        listings.title,
        listings.description,
        listings.price,
        listings.category,
        listings.condition,
        listings.pickup_location,
        listings.created_at,
        users.name AS seller_name,
        users.email AS seller_email,
        users.is_suspended AS seller_suspended,
        universities.name AS university_name,
        COALESCE(
          JSON_AGG(
            listing_images.image_url
            ORDER BY listing_images.id
          ) FILTER (
            WHERE listing_images.id IS NOT NULL
              AND listing_images.image_url IS NOT NULL
              AND TRIM(listing_images.image_url) <> ''
          ),
          '[]'
        ) AS images
      FROM listings
      JOIN users ON listings.seller_id = users.id
      JOIN universities ON listings.university_id = universities.id
      LEFT JOIN listing_images ON listings.id = listing_images.listing_id
      ${whereClause}
      GROUP BY
        listings.id,
        users.name,
        users.email,
        users.is_suspended,
        universities.name
      ORDER BY listings.created_at DESC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
    `;

    const [countResult, dataResult, categoriesResult] = await Promise.all([
      pool.query(countQuery, params),
      pool.query(dataQuery, dataParams),
      pool.query(
        'SELECT DISTINCT category FROM listings ORDER BY category ASC',
      ),
    ]);

    const total = countResult.rows[0]?.total ?? 0;

    res.json({
      status: 'ok',
      listings: dataResult.rows,
      categories: categoriesResult.rows.map((r) => r.category),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('Admin get listings error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to load listings',
    });
  }
});

router.delete('/listings/:listingId', async (req, res) => {
  const listingId = Number.parseInt(req.params.listingId, 10);
  if (Number.isNaN(listingId)) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid listing ID',
    });
  }

  const reason = String(req.body?.reason || '').trim() || 'Removed by admin';
  let client;

  try {
    client = await pool.connect();
    await client.query('BEGIN');

    const existing = await client.query(
      `SELECT listings.id, listings.title, listings.seller_id, users.email AS seller_email
       FROM listings
       JOIN users ON users.id = listings.seller_id
       WHERE listings.id = $1`,
      [listingId],
    );

    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'error',
        message: 'Listing not found',
      });
    }

    const listing = existing.rows[0];

    // Remove dependent messages/conversations if those tables exist
    const tableCheck = await client.query(
      `SELECT to_regclass('public.conversations') AS conversations,
              to_regclass('public.messages') AS messages`,
    );

    if (tableCheck.rows[0]?.conversations) {
      if (tableCheck.rows[0]?.messages) {
        await client.query(
          `DELETE FROM messages
           WHERE conversation_id IN (
             SELECT id FROM conversations WHERE listing_id = $1
           )`,
          [listingId],
        );
      }
      await client.query('DELETE FROM conversations WHERE listing_id = $1', [
        listingId,
      ]);
    }

    await client.query('DELETE FROM listings WHERE id = $1', [listingId]);
    await client.query('COMMIT');

    await logAudit(req.adminUser.id, 'DELETE_LISTING', 'listing', listingId, {
      title: listing.title,
      sellerId: listing.seller_id,
      sellerEmail: listing.seller_email,
      reason,
    });

    res.json({
      status: 'ok',
      message: 'Listing removed',
    });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
    }
    console.error('Admin delete listing error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to remove listing',
    });
  } finally {
    if (client) client.release();
  }
});

/* ---- User Management ---- */
router.get('/users', async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const search = String(req.query.search || '').trim();
    const role = String(req.query.role || '').trim();
    const status = String(req.query.status || '').trim();

    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(users.name ILIKE $${idx} OR users.email ILIKE $${idx} OR COALESCE(users.phone, '') ILIKE $${idx})`,
      );
    }

    if (role && VALID_ROLES.has(role)) {
      params.push(role);
      conditions.push(`users.role = $${params.length}`);
    }

    if (status === 'suspended') {
      conditions.push('users.is_suspended = TRUE');
    } else if (status === 'active') {
      conditions.push('users.is_suspended = FALSE');
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countQuery = `SELECT COUNT(*)::int AS total FROM users ${whereClause}`;

    const dataParams = [...params, limit, offset];
    const dataQuery = `
      SELECT
        users.id,
        users.name,
        users.email,
        users.phone,
        users.role,
        users.is_suspended,
        users.created_at,
        COUNT(listings.id)::int AS listing_count
      FROM users
      LEFT JOIN listings ON listings.seller_id = users.id
      ${whereClause}
      GROUP BY users.id
      ORDER BY users.created_at DESC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
    `;

    const [countResult, dataResult] = await Promise.all([
      pool.query(countQuery, params),
      pool.query(dataQuery, dataParams),
    ]);

    const total = countResult.rows[0]?.total ?? 0;

    res.json({
      status: 'ok',
      users: dataResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('Admin get users error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to load users',
    });
  }
});

router.patch('/users/:userId/suspend', async (req, res) => {
  try {
    const targetId = Number.parseInt(req.params.userId, 10);
    if (Number.isNaN(targetId)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid user ID',
      });
    }

    if (targetId === req.adminUser.id) {
      return res.status(400).json({
        status: 'error',
        message: 'You cannot suspend your own account',
      });
    }

    const { isSuspended, reason } = req.body;
    if (typeof isSuspended !== 'boolean') {
      return res.status(400).json({
        status: 'error',
        message: 'isSuspended boolean is required',
      });
    }

    const existing = await pool.query(
      'SELECT id, name, email, role FROM users WHERE id = $1',
      [targetId],
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found',
      });
    }

    const target = existing.rows[0];
    if (target.role === 'admin' && req.adminUser.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Moderators cannot suspend administrator accounts',
      });
    }

    const updated = await pool.query(
      `UPDATE users
       SET is_suspended = $1
       WHERE id = $2
       RETURNING id, name, email, phone, role, is_suspended, created_at`,
      [isSuspended, targetId],
    );

    await logAudit(
      req.adminUser.id,
      isSuspended ? 'SUSPEND_USER' : 'UNSUSPEND_USER',
      'user',
      targetId,
      {
        email: target.email,
        reason: String(reason || '').trim() || undefined,
      },
    );

    res.json({
      status: 'ok',
      user: updated.rows[0],
    });
  } catch (error) {
    console.error('Admin suspend user error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to update user status',
    });
  }
});

router.patch('/users/:userId/role', requireSuperAdmin, async (req, res) => {
  try {
    const targetId = Number.parseInt(req.params.userId, 10);
    if (Number.isNaN(targetId)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid user ID',
      });
    }

    const { role } = req.body;
    if (!VALID_ROLES.has(role)) {
      return res.status(400).json({
        status: 'error',
        message: 'Role must be one of: student, moderator, admin',
      });
    }

    if (targetId === req.adminUser.id && role !== 'admin') {
      return res.status(400).json({
        status: 'error',
        message: 'You cannot demote your own admin account',
      });
    }

    const existing = await pool.query(
      'SELECT id, email, role FROM users WHERE id = $1',
      [targetId],
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found',
      });
    }

    const previousRole = existing.rows[0].role;

    const updated = await pool.query(
      `UPDATE users
       SET role = $1
       WHERE id = $2
       RETURNING id, name, email, phone, role, is_suspended, created_at`,
      [role, targetId],
    );

    await logAudit(req.adminUser.id, 'UPDATE_USER_ROLE', 'user', targetId, {
      email: existing.rows[0].email,
      fromRole: previousRole,
      toRole: role,
    });

    res.json({
      status: 'ok',
      user: updated.rows[0],
    });
  } catch (error) {
    console.error('Admin update role error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to update user role',
    });
  }
});

/* ---- Universities Management ---- */
router.get('/universities', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        universities.id,
        universities.name,
        universities.created_at,
        COUNT(listings.id)::int AS listing_count
      FROM universities
      LEFT JOIN listings ON listings.university_id = universities.id
      GROUP BY universities.id
      ORDER BY universities.name ASC
    `);

    res.json({
      status: 'ok',
      universities: result.rows,
    });
  } catch (error) {
    console.error('Admin get universities error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to load universities',
    });
  }
});

router.post('/universities', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({
        status: 'error',
        message: 'University name is required',
      });
    }

    const result = await pool.query(
      `INSERT INTO universities (name)
       VALUES ($1)
       RETURNING id, name, created_at`,
      [name],
    );

    const university = result.rows[0];

    await logAudit(
      req.adminUser.id,
      'CREATE_UNIVERSITY',
      'university',
      university.id,
      { name },
    );

    res.status(201).json({
      status: 'ok',
      university: { ...university, listing_count: 0 },
    });
  } catch (error) {
    if (error && error.code === '23505') {
      return res.status(409).json({
        status: 'error',
        message: 'A university with this name already exists',
      });
    }
    console.error('Admin create university error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to create university',
    });
  }
});

router.patch('/universities/:universityId', async (req, res) => {
  try {
    const universityId = Number.parseInt(req.params.universityId, 10);
    if (Number.isNaN(universityId)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid university ID',
      });
    }

    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({
        status: 'error',
        message: 'University name is required',
      });
    }

    const existing = await pool.query(
      'SELECT id, name FROM universities WHERE id = $1',
      [universityId],
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'University not found',
      });
    }

    const updated = await pool.query(
      `UPDATE universities
       SET name = $1
       WHERE id = $2
       RETURNING id, name, created_at`,
      [name, universityId],
    );

    await logAudit(
      req.adminUser.id,
      'UPDATE_UNIVERSITY',
      'university',
      universityId,
      { fromName: existing.rows[0].name, toName: name },
    );

    res.json({
      status: 'ok',
      university: updated.rows[0],
    });
  } catch (error) {
    if (error && error.code === '23505') {
      return res.status(409).json({
        status: 'error',
        message: 'A university with this name already exists',
      });
    }
    console.error('Admin update university error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to update university',
    });
  }
});

router.delete('/universities/:universityId', async (req, res) => {
  try {
    const universityId = Number.parseInt(req.params.universityId, 10);
    if (Number.isNaN(universityId)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid university ID',
      });
    }

    const existing = await pool.query(
      `SELECT
         universities.id,
         universities.name,
         COUNT(listings.id)::int AS listing_count
       FROM universities
       LEFT JOIN listings ON listings.university_id = universities.id
       WHERE universities.id = $1
       GROUP BY universities.id`,
      [universityId],
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({
        status: 'error',
        message: 'University not found',
      });
    }

    if (existing.rows[0].listing_count > 0) {
      return res.status(409).json({
        status: 'error',
        message:
          'Cannot delete a university that still has active listings. Remove its listings first.',
      });
    }

    await pool.query('DELETE FROM universities WHERE id = $1', [universityId]);

    await logAudit(
      req.adminUser.id,
      'DELETE_UNIVERSITY',
      'university',
      universityId,
      { name: existing.rows[0].name },
    );

    res.json({
      status: 'ok',
      message: 'University deleted',
    });
  } catch (error) {
    console.error('Admin delete university error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to delete university',
    });
  }
});

/* ---- Audit Logs ---- */
router.get('/audit-logs', async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);

    const [countResult, logsResult] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total FROM admin_audit_logs'),
      pool.query(
        `SELECT
           admin_audit_logs.id,
           admin_audit_logs.action,
           admin_audit_logs.target_type,
           admin_audit_logs.target_id,
           admin_audit_logs.details,
           admin_audit_logs.created_at,
           users.name AS admin_name,
           users.email AS admin_email
         FROM admin_audit_logs
         JOIN users ON users.id = admin_audit_logs.admin_id
         ORDER BY admin_audit_logs.created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset],
      ),
    ]);

    const total = countResult.rows[0]?.total ?? 0;

    res.json({
      status: 'ok',
      logs: logsResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('Admin get audit logs error:', error);
    res.status(500).json({
      status: 'error',
      message: 'Failed to load audit logs',
    });
  }
});

module.exports = router;
