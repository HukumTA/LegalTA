/**
 * Security Middlewares: Security Headers, CORS Policy, and Rate Limiting
 */

const crypto = require('crypto');

// Default allowed origins (extend via ALLOWED_ORIGINS comma-separated env var)
const DEFAULT_ORIGINS = [
  'https://hukumta.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
];

function getAllowedOrigins() {
  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...envOrigins]);
}

function corsOptionsDelegate(req, callback) {
  const origin = req.header('Origin');
  // Allow same-origin / server-to-server requests with no Origin header
  if (!origin) {
    return callback(null, { origin: false });
  }

  const allowed = getAllowedOrigins();
  const host = req.header('Host');
  const isSameHost =
    host && (origin === `https://${host}` || origin === `http://${host}`);

  if (allowed.has(origin) || isSameHost) {
    return callback(null, {
      origin: true,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Api-Key'],
      maxAge: 600
    });
  }

  return callback(null, { origin: false });
}

/**
 * Set strict defensive HTTP security headers on all responses
 */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-XSS-Protection', '0');

  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}

/**
 * Lightweight sliding-window in-memory rate limiter
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 100, message = 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat lagi.' } = {}) {
  const hits = new Map();

  // Periodic cleanup to prevent unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, Math.min(windowMs, 60 * 1000));
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return function rateLimitMiddleware(req, res, next) {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') || req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();

    let entry = hits.get(clientIp);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(clientIp, entry);
    } else {
      entry.count += 1;
    }

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      return res.status(429).json({
        success: false,
        message
      });
    }

    next();
  };
}

/**
 * Timing-safe string comparison helper
 */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Admin API key guard for sensitive endpoints (leads, DB diagnostics)
 * Fails closed when ADMIN_API_KEY is not set.
 */
function requireAdminAuth(req, res, next) {
  const configuredKey = (process.env.ADMIN_API_KEY || '').trim();
  if (!configuredKey || configuredKey.length < 16) {
    return res.status(403).json({
      success: false,
      message: 'Akses ditolak.'
    });
  }

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerKey = (req.headers['x-admin-api-key'] || '').toString().trim();
  const providedKey = bearerToken || headerKey;

  if (!providedKey || !safeEqual(providedKey, configuredKey)) {
    return res.status(401).json({
      success: false,
      message: 'Autentikasi admin diperlukan.'
    });
  }

  next();
}

module.exports = {
  corsOptionsDelegate,
  securityHeaders,
  createRateLimiter,
  requireAdminAuth,
  safeEqual
};
