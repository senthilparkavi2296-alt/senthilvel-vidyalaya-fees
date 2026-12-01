const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'sv_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory rate limiter for login attempts (per IP)
const loginAttempts = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  // Ephemeral fallback for local staging if SESSION_SECRET is not set
  if (!global.__svEphemeralSecret) {
    global.__svEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return global.__svEphemeralSecret;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signToken(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  header.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  });
  return cookies;
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry) return { allowed: true, remaining: MAX_ATTEMPTS };
  if (now - entry.firstAttempt > WINDOW_MS) {
    loginAttempts.delete(ip);
    return { allowed: true, remaining: MAX_ATTEMPTS };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((WINDOW_MS - (now - entry.firstAttempt)) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, remaining: MAX_ATTEMPTS - entry.count };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.firstAttempt > WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, firstAttempt: now });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function isAdminConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD);
}

function verifyAdminCredentials(username, password) {
  const expectedUser = (process.env.ADMIN_USERNAME || 'admin').trim();
  if (String(username || '').trim() !== expectedUser) return false;

  if (process.env.ADMIN_PASSWORD_HASH) {
    return verifyPassword(password, process.env.ADMIN_PASSWORD_HASH);
  }
  if (process.env.ADMIN_PASSWORD) {
    const a = Buffer.from(String(password || ''));
    const b = Buffer.from(String(process.env.ADMIN_PASSWORD));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return false;
}

function requireAdminAuth(req, res, next) {
  // Publicly allowed endpoints
  const publicPaths = ['/api/health', '/api/auth/login', '/api/auth/logout', '/api/auth/status'];
  if (publicPaths.includes(req.path) || !req.path.startsWith('/api/')) {
    return next();
  }

  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  const session = verifyToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required. Please log in as Administrator.' });
  }
  req.adminUser = session.user;
  next();
}

function setSessionCookie(res, username) {
  const token = signToken({
    user: username,
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS
  });
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// AES-256-GCM Backup Encryption / Decryption
function getBackupKey() {
  const raw = process.env.BACKUP_ENCRYPTION_KEY || getSessionSecret();
  return crypto.createHash('sha256').update(String(raw)).digest();
}

function encryptBackupJson(jsonObj) {
  const key = getBackupKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(jsonObj);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    encrypted: true,
    algorithm: 'aes-256-gcm',
    createdAt: new Date().toISOString(),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64')
  }, null, 2);
}

function decryptBackupJson(encryptedPayload) {
  const obj = typeof encryptedPayload === 'string' ? JSON.parse(encryptedPayload) : encryptedPayload;
  if (!obj || !obj.encrypted || !obj.iv || !obj.tag || !obj.data) {
    throw new Error('Invalid encrypted backup format');
  }
  const key = getBackupKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(obj.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(obj.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(obj.data, 'base64')),
    decipher.final()
  ]).toString('utf8');
  return JSON.parse(decrypted);
}

module.exports = {
  hashPassword,
  verifyAdminCredentials,
  isAdminConfigured,
  requireAdminAuth,
  setSessionCookie,
  clearSessionCookie,
  parseCookies,
  verifyToken,
  SESSION_COOKIE_NAME,
  getClientIp,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  encryptBackupJson,
  decryptBackupJson
};
