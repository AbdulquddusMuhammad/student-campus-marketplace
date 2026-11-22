const pool = require('../db');

const STAFF_ROLES = new Set(['admin', 'moderator']);

async function requireAdmin(req, res, next) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required',
      });
    }

    const result = await pool.query(
      `SELECT id, name, email, role, is_suspended
       FROM users
       WHERE id = $1`,
      [req.userId],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        status: 'error',
        message: 'Account no longer exists',
      });
    }

    const user = result.rows[0];

    if (user.is_suspended) {
      return res.status(403).json({
        status: 'error',
        message: 'This account has been suspended',
      });
    }

    if (!STAFF_ROLES.has(user.role)) {
      return res.status(403).json({
        status: 'error',
        message: 'Admin privileges required',
      });
    }

    req.adminUser = user;
    next();
  } catch (error) {
    console.error('Admin authorization error:', error);

    if (error && error.code === '42703') {
      return res.status(500).json({
        status: 'error',
        message:
          'Admin database columns are missing. Run `npm run admin:setup` in server/.',
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to verify admin privileges',
    });
  }
}

function requireSuperAdmin(req, res, next) {
  if (!req.adminUser || req.adminUser.role !== 'admin') {
    return res.status(403).json({
      status: 'error',
      message: 'Full administrator role is required for this action',
    });
  }

  next();
}

module.exports = {
  requireAdmin,
  requireSuperAdmin,
};
