/**
 * NEON RUSH ARENA 2.0 — Free, Zero-Dependency Authentication & Security Utilities
 * Uses Node.js built-in crypto (scrypt password hashing, SHA-256 token digests,
 * timing-safe comparisons, and CSPRNG session/reset tokens).
 */
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
const SCRYPT_KEYLEN = 64;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(password), salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  const derived = scryptSync(String(password), salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateToken(byteLength = 32) {
  return randomBytes(byteLength).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function sanitizeUsername(name) {
  return String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9 _.-]/g, '')
    .slice(0, 24);
}

export function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function extractBearerToken(req) {
  const authHeader = req.headers?.authorization || '';
  if (authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
  const cookieHeader = req.headers?.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)nr_session=([^;]+)/);
  if (match) return decodeURIComponent(match[1]);
  return null;
}

/**
 * Simple sliding-window in-memory rate limiter (zero external services).
 */
export function createRateLimiter({ windowMs = 60_000, max = 60 } = {}) {
  const hits = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now - entry.start > windowMs) hits.delete(key);
    }
  }, Math.max(30_000, windowMs));
  if (typeof cleanup.unref === 'function') cleanup.unref();

  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      entry = { start: now, count: 0 };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  };
}
