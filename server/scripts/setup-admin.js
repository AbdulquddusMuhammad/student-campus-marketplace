/**
 * Runs the idempotent admin database migration and optionally creates or
 * promotes an administrator account.
 *
 * Usage:
 *   npm run admin:setup
 *   npm run admin:setup -- --email admin@campus.edu --password StrongPassword123 --name "Campus Admin"
 *   npm run admin:setup -- --email existing@campus.edu
 */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const pool = require('../db');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const migrationPath = path.join(
    __dirname,
    '..',
    'database',
    'admin_migration.sql',
  );

  console.log('1. Applying admin database migration...');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  await pool.query(sql);
  console.log('   Migration applied successfully.');

  const email = (args.email || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = args.password || process.env.ADMIN_PASSWORD || '';
  const name = (args.name || process.env.ADMIN_NAME || 'Campus Admin').trim();

  if (!email) {
    console.log(
      '\nNo --email (or ADMIN_EMAIL) provided. Skipping admin user creation/promotion.',
    );
    console.log(
      'To create or promote an admin later, run:\n  npm run admin:setup -- --email admin@campus.edu --password YourPassword --name "Campus Admin"',
    );
    return;
  }

  const existing = await pool.query(
    'SELECT id, name, email, role FROM users WHERE email = $1',
    [email],
  );

  if (existing.rows.length > 0) {
    const user = existing.rows[0];
    if (password) {
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await pool.query(
        `UPDATE users
         SET role = 'admin', is_suspended = FALSE, password_hash = $1
         WHERE id = $2`,
        [passwordHash, user.id],
      );
      console.log(
        `2. Promoted existing user ${email} (id=${user.id}) to admin and updated password.`,
      );
    } else {
      await pool.query(
        `UPDATE users
         SET role = 'admin', is_suspended = FALSE
         WHERE id = $1`,
        [user.id],
      );
      console.log(`2. Promoted existing user ${email} (id=${user.id}) to admin.`);
    }
    return;
  }

  if (!password || password.length < 6) {
    throw new Error(
      `User ${email} does not exist yet. Provide --password (min 6 chars) to create the admin account.`,
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const created = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, is_suspended)
     VALUES ($1, $2, $3, 'admin', FALSE)
     RETURNING id, name, email, role`,
    [name, email, passwordHash],
  );

  console.log(
    `2. Created admin account: ${created.rows[0].email} (id=${created.rows[0].id})`,
  );
}

main()
  .catch((error) => {
    console.error('Admin setup failed:', error.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
