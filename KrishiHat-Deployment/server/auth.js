// auth.js - password hashing, JWT tokens and role guards.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const store = require('./store');
const { HttpError } = require('./validate');

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error('JWT_SECRET is missing or too short (use 32+ random characters).');
  return s;
};

const hashPassword = (plain) => bcrypt.hash(plain, 10);
const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, secret(), { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

// Safe shape sent to the browser (never includes the password hash).
const publicUser = (u) => ({
  id: u.id, name: u.name, role: u.role, st: u.active ? 1 : 0, dist: u.district, ph: u.phone, em: u.email, bm: u.bookmarks || []
});

// Reads "Authorization: Bearer <token>". Sets req.user when valid. Never blocks.
async function attachUser(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) {
      const payload = jwt.verify(h.slice(7), secret());
      const user = await store.getUserById(payload.sub);
      // A deactivated or deleted account loses access immediately, even with a valid token.
      if (user && user.active) req.user = user;
    }
  } catch (_) { /* invalid or expired token: treat as visitor */ }
  next();
}

const requireAuth = (req, _res, next) =>
  req.user ? next() : next(new HttpError(401, 'Please log in.'));

const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please log in.'));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have permission to do this.'));
  next();
};

module.exports = { hashPassword, verifyPassword, signToken, publicUser, attachUser, requireAuth, requireRole };
