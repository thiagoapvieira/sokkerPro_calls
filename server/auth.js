// Password gate for the whole platform: one shared password, a signed session cookie,
// and brute-force limits. Nothing here logs or stores the password itself.
import crypto from 'node:crypto';
import net from 'node:net';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const MAXMEM = 128 * 1024 * 1024;
const MAX_PASSWORD = 256;

/** scrypt$<log2 N>$<r>$<p>$<salt>$<key>, all base64url. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password).normalize('NFC'), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: MAXMEM });
  return `scrypt$15$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, ln, r, p, saltB, keyB] = parts;
  const want = Buffer.from(keyB, 'base64url');
  const pw = String(password ?? '');
  if (!pw || pw.length > MAX_PASSWORD || want.length !== 32) return false;
  const got = await scrypt(pw.normalize('NFC'), Buffer.from(saltB, 'base64url'), want.length,
    { N: 1 << Number(ln), r: Number(r), p: Number(p), maxmem: MAXMEM });
  return crypto.timingSafeEqual(got, want);
}

// ---- session cookie: v1.<expiry ms>.<nonce>.<hmac> ----
// The HMAC also covers a fingerprint of the password hash, so changing the password
// signs everyone out at once.
const b64hmac = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('base64url');
const fingerprint = (passHash) => crypto.createHash('sha256').update(String(passHash)).digest('base64url').slice(0, 16);
const SESSION_RE = /^v1\.(\d{13})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$/;

export function makeSession(secret, passHash, ttlMs) {
  const exp = Date.now() + ttlMs;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const body = `v1.${exp}.${nonce}`;
  return { value: `${body}.${b64hmac(secret, `${body}.${fingerprint(passHash)}`)}`, exp };
}

export function checkSession(value, secret, passHash) {
  const m = SESSION_RE.exec(String(value || ''));
  if (!m || Number(m[1]) < Date.now()) return false;
  const want = Buffer.from(b64hmac(secret, `v1.${m[1]}.${m[2]}.${fingerprint(passHash)}`));
  const got = Buffer.from(m[3]);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export function readCookie(req, name) {
  const raw = req.headers.cookie;
  if (!raw || raw.length > 8192) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/** Real client IP: nginx sets X-Real-IP (already the visitor's IP behind Cloudflare). Only trusted from loopback. */
export function clientIp(req) {
  const peer = req.socket.remoteAddress || '';
  const loopback = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  const fwd = String(req.headers['x-real-ip'] || '').trim();
  return loopback && net.isIP(fwd) ? fwd : peer;
}

/** Same-origin check for anything that changes state (blocks CSRF and cross-site WebSocket use). */
export function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

// ---- brute-force limits ----
// Per IP: 5 wrong passwords in 15 minutes locks that IP for 15 minutes.
// Everyone together: past 60 wrong passwords in 15 minutes, every attempt waits 3 s first.
// At most 4 password checks run at once (scrypt is deliberately slow).
const WINDOW = 15 * 60_000;
const PER_IP = 5;
const GLOBAL_SLOW = 60;
const MAX_INFLIGHT = 4;
const fails = new Map(); // ip -> { n, first, until }
let globalFails = [];
let inflight = 0;

function pruneAll(now) {
  globalFails = globalFails.filter((t) => now - t < WINDOW);
  if (fails.size > 20_000) {
    for (const [ip, f] of fails) if (now - f.first > WINDOW && f.until < now) fails.delete(ip);
    if (fails.size > 20_000) fails.clear();
  }
}

/** ms this IP must still wait, or 0. */
export function lockedFor(ip) {
  const f = fails.get(ip);
  if (!f) return 0;
  const now = Date.now();
  if (f.until > now) return f.until - now;
  if (now - f.first > WINDOW) fails.delete(ip);
  return 0;
}

export function recordFailure(ip) {
  const now = Date.now();
  let f = fails.get(ip);
  if (!f || now - f.first > WINDOW) f = { n: 0, first: now, until: 0 };
  f.n += 1;
  if (f.n >= PER_IP) f.until = now + WINDOW;
  fails.set(ip, f);
  globalFails.push(now);
  pruneAll(now);
}

export function recordSuccess(ip) { fails.delete(ip); }

export const underAttack = () => globalFails.filter((t) => Date.now() - t < WINDOW).length >= GLOBAL_SLOW;

/** Runs fn if a check slot is free, otherwise returns null. */
export async function withSlot(fn) {
  if (inflight >= MAX_INFLIGHT) return null;
  inflight += 1;
  try { return await fn(); } finally { inflight -= 1; }
}

export const LIMITS = { PER_IP, WINDOW, MAX_PASSWORD };
