// Calls: password gate, token issuer, captions switch, transcript download, LiveKit proxy, static site.
// One port for everything, so the public side only needs one proxy rule. Everything lives under BASE
// (sokkerpro.com/realizemeeting/), and everything except the password screen needs a session.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import httpProxy from 'http-proxy';
import { AccessToken, AgentDispatchClient, DataPacket_Kind, RoomServiceClient, TokenVerifier } from 'livekit-server-sdk';
import { ParticipantInfo_Kind } from '@livekit/protocol';
import {
  checkSession, clientIp, LIMITS, lockedFor, makeSession, readCookie, recordFailure, recordSuccess,
  sameOrigin, underAttack, verifyPassword, withSlot,
} from './auth.js';
import { loginPage } from './login.js';
import { createContext } from './context.js';
import { createAiContext } from './context-ai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const { LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET } = process.env;
const LK_HTTP = (process.env.LIVEKIT_URL || 'ws://127.0.0.1:7880').replace(/^ws/, 'http');
const PORT = Number(process.env.PORT || 7890);
const HOST = process.env.HOST || '127.0.0.1';
const WEB = path.join(ROOT, 'web', 'dist');
const DATA = path.join(ROOT, 'data');
const TRANSCRIPTS = path.join(DATA, 'transcripts');
const CHATS = path.join(DATA, 'chat');
const SPACES_FILE = path.join(DATA, 'spaces.json');
const MEETINGS_FILE = path.join(DATA, 'meetings.json');
// The SokkerPRO admin (bot1 on the other server, page Realize) makes meeting codes through /api/admin/.
// Only the SHA-256 of its key lives here; the key itself is in bot1's .env.
const ADMIN_KEY_SHA256 = String(process.env.REALIZE_ADMIN_KEY_SHA256 || '').toLowerCase();
const PUBLIC_ORIGIN = 'https://sokkerpro.com';
fs.mkdirSync(CHATS, { recursive: true });
const AGENT = 'transcriber';

const BASE = '/realizemeeting'; // public path prefix; nginx forwards it unchanged
const PASS_HASH = process.env.REALIZE_PASS_HASH || '';
const SESSION_SECRET = process.env.REALIZE_SESSION_SECRET || '';
const COOKIE = 'realize_session';
const SESSION_TTL = 7 * 24 * 3600_000;
if (!PASS_HASH.startsWith('scrypt$') || SESSION_SECRET.length < 32) {
  console.error('REALIZE_PASS_HASH / REALIZE_SESSION_SECRET missing in .env: run `node server/set-password.mjs`');
  process.exit(1);
}
// The only files anyone may fetch without a session (the password screen needs them).
const PUBLIC_FILES = new Set(['/login.css', '/brand/mark.png', '/brand/favicon.png', '/brand/realizegreen-wordmark.png', '/fonts/inter-latin.woff2', '/fonts/inter-latin-ext.woff2', '/fonts/bebas-neue-400-latin.woff2', '/sky/stars-a.svg', '/sky/stars-b.svg']);

const rooms = new RoomServiceClient(LK_HTTP, KEY, SECRET);
const dispatch = new AgentDispatchClient(LK_HTTP, KEY, SECRET);
const verifier = new TokenVerifier(KEY, SECRET);
const proxy = httpProxy.createProxyServer({ target: LK_HTTP, ws: true, xfwd: true });
proxy.on('error', (err, _req, res) => {
  if (res && res.writeHead && !res.headersSent) { res.writeHead(502); res.end('media server unavailable'); }
  else if (res && res.destroy) res.destroy();
});

const ROOM_RE = /^[a-z0-9]{3,12}(-[a-z0-9]{3,12}){0,3}$/;
const recentDispatch = new Map(); // room -> ms of last dispatch we created

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    const onData = (c) => {
      raw += c;
      if (raw.length > limit) {
        // stop collecting, drain the rest (nginx caps bodies at 64 KB) and answer 413
        req.off('data', onData);
        req.resume();
        raw = '';
        reject(new HttpError(413, 'too_large'));
      }
    };
    req.on('data', onData);
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

// JSON bodies only: a cross-site <form> can't send application/json without a CORS preflight.
async function readBody(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'json_only');
  const raw = await readRaw(req, 10_000);
  try {
    const v = raw ? JSON.parse(raw) : {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch { throw new HttpError(400, 'bad_json'); }
}

const SAFE_HOST = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i;
function securityHeaders(req, res, csp) {
  const host = SAFE_HOST.test(req.headers.host || '') ? req.headers.host : '';
  res.setHeader('content-security-policy', csp || [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "media-src 'self' blob: mediastream:", "font-src 'self'",
    `connect-src 'self'${host ? ` wss://${host} ws://${host}` : ''}`, "worker-src 'self' blob:",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '));
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'same-origin');
  res.setHeader('permissions-policy', 'camera=(self), microphone=(self), display-capture=(self), autoplay=(self), fullscreen=(self), speaker-selection=(self), geolocation=(), payment=(), usb=(), accelerometer=()');
  res.setHeader('cross-origin-opener-policy', 'same-origin');
  res.setHeader('cross-origin-resource-policy', 'same-origin');
  res.setHeader('x-robots-tag', 'noindex, nofollow');
  if (req.headers['x-forwarded-proto'] === 'https') res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
}
const LOGIN_CSP = "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

function redirect(res, to, code = 303) {
  res.writeHead(code, { location: to, 'cache-control': 'no-store' });
  res.end();
}

const hasSession = (req) => checkSession(readCookie(req, COOKIE), SESSION_SECRET, PASS_HASH);

async function claimsFromAuth(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  try {
    const claims = await verifier.verify(m[1]);
    return claims.video?.room ? claims : null;
  } catch { return null; }
}

async function roomFromAuth(req) {
  return (await claimsFromAuth(req))?.video?.room || null;
}

// The captions agent is recognised by its participant kind, which only the server sets.
// (Attributes such as role are writable by every participant, so they prove nothing.)
const isAgent = (p) => p.kind === ParticipantInfo_Kind.AGENT;
const humans = (parts) => parts.filter((p) => !isAgent(p));

// ---- community spaces: persistent rooms listed on the home page ----
function loadSpaces() {
  try { return JSON.parse(fs.readFileSync(SPACES_FILE, 'utf8')); } catch { return []; }
}
function saveSpaces(list) {
  fs.writeFileSync(SPACES_FILE + '.tmp', JSON.stringify(list, null, 2));
  fs.renameSync(SPACES_FILE + '.tmp', SPACES_FILE);
}
// Words of 3-12 letters only, so the result always fits ROOM_RE (each part 3-12 chars).
function slugWords(name) {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-')
    .split('-').filter((w) => w.length >= 3).map((w) => w.slice(0, 12)).slice(0, 3);
}
const hex4 = () => crypto.randomBytes(2).toString('hex');
const RESERVED_SLUGS = new Set(['glossary', 'login', 'logout']); // app pages, not rooms
function uniqueSlug(name, isTaken) {
  const taken = (s) => RESERVED_SLUGS.has(s) || isTaken(s);
  const words = slugWords(name);
  let slug = words.length ? words.join('-') : `space-${hex4()}`;
  // bounded: a few random suffixes, then a fully random slug (never loops forever)
  for (let i = 0; i < 20 && (taken(slug) || !ROOM_RE.test(slug)); i++) slug = `${words.slice(0, 2).join('-') || 'space'}-${hex4()}`;
  if (taken(slug) || !ROOM_RE.test(slug)) slug = `space-${crypto.randomBytes(4).toString('hex')}`;
  return slug;
}

async function listSpaces(_req, res) {
  const spaces = loadSpaces();
  const live = new Map();
  const active = await rooms.listRooms(spaces.map((s) => s.slug)).catch(() => []);
  await Promise.all(active.map(async (r) => {
    const parts = humans(await rooms.listParticipants(r.name).catch(() => []));
    live.set(r.name, parts.map((p) => p.name || p.identity));
  }));
  json(res, 200, {
    spaces: spaces.map((s) => ({ slug: s.slug, name: s.name, people: live.get(s.slug) || [] }))
      .sort((a, b) => b.people.length - a.people.length || a.name.localeCompare(b.name)),
  });
}

async function createSpace(req, res) {
  // rooms are made only in the SokkerPRO admin now (07/12/2026); existing spaces still open
  if (!process.env.REALIZE_ALLOW_SPACES) return json(res, 403, { error: 'disabled' });
  const body = await readBody(req);
  const name = String(body.name || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (name.length < 2) return json(res, 400, { error: 'invalid_name' });
  if (loadSpaces().length >= 500) return json(res, 429, { error: 'too_many_spaces' });
  const spaces = loadSpaces();
  const existing = spaces.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (existing) return json(res, 200, existing);
  const slug = uniqueSlug(name, (x) => spaces.some((s) => s.slug === x));
  const space = { slug, name, created: Date.now() };
  spaces.push(space);
  saveSpaces(spaces);
  json(res, 201, space);
}

// ---- meetings: a room opens only for a code made in the SokkerPRO admin (or an existing space) ----
// Since 07/12/2026 nobody can start a room from the site: "New meeting" and "Create a space" are gone.
function loadMeetings() {
  try {
    const v = JSON.parse(fs.readFileSync(MEETINGS_FILE, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
function saveMeetings(m) {
  fs.writeFileSync(MEETINGS_FILE + '.tmp', JSON.stringify(m, null, 2));
  fs.renameSync(MEETINGS_FILE + '.tmp', MEETINGS_FILE);
}
function roomExists(room) {
  return Object.hasOwn(loadMeetings(), room) || loadSpaces().some((s) => s.slug === room);
}
// Same look as the codes the site used to make: abc-defg-hij (no "l", it reads like "i").
function meetingCode() {
  const a = 'abcdefghijkmnopqrstuvwxyz';
  const pick = (n) => Array.from({ length: n }, () => a[crypto.randomInt(a.length)]).join('');
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}
function adminKeyOk(req) {
  const m = /^Bearer\s+(\S{20,200})$/.exec(String(req.headers.authorization || ''));
  if (!m || ADMIN_KEY_SHA256.length !== 64) return false;
  const got = crypto.createHash('sha256').update(m[1]).digest();
  const want = Buffer.from(ADMIN_KEY_SHA256, 'hex');
  return want.length === 32 && crypto.timingSafeEqual(got, want);
}
const meetingOut = (code, m, people = 0) => ({ code, link: `${PUBLIC_ORIGIN}${BASE}/${code}`, note: m.note || '', created: m.created, people });
// /api/admin/meetings: GET lists, POST makes one ({note}), POST /delete removes one ({code}).
async function admin(req, res, p) {
  if (!adminKeyOk(req)) return json(res, 401, { error: 'unauthorized' });
  if (p === '/api/admin/meetings' && req.method === 'GET') {
    const all = loadMeetings();
    const codes = Object.keys(all).sort((a, b) => (all[b].created || 0) - (all[a].created || 0)).slice(0, 200);
    const live = new Map();
    const active = codes.length ? await rooms.listRooms(codes).catch(() => []) : [];
    await Promise.all(active.map(async (r) => live.set(r.name, humans(await rooms.listParticipants(r.name).catch(() => [])).length)));
    return json(res, 200, { meetings: codes.map((c) => meetingOut(c, all[c], live.get(c) || 0)) });
  }
  if (p === '/api/admin/meetings' && req.method === 'POST') {
    const body = await readBody(req);
    const note = String(body.note || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const all = loadMeetings();
    if (Object.keys(all).length >= 5000) return json(res, 429, { error: 'too_many_meetings' });
    let code = meetingCode();
    for (let i = 0; i < 20 && (Object.hasOwn(all, code) || RESERVED_SLUGS.has(code) || loadSpaces().some((s) => s.slug === code)); i++) code = meetingCode();
    if (Object.hasOwn(all, code)) return json(res, 500, { error: 'no_code' });
    all[code] = { created: Date.now(), note };
    saveMeetings(all);
    console.log(`[admin] meeting ${code} made${note ? ` (${note})` : ''} from ${clientIp(req)}`);
    return json(res, 201, meetingOut(code, all[code]));
  }
  if (p === '/api/admin/meetings/delete' && req.method === 'POST') {
    const body = await readBody(req);
    const code = String(body.code || '').toLowerCase().trim();
    const all = loadMeetings();
    if (!Object.hasOwn(all, code)) return json(res, 404, { error: 'not_found' });
    delete all[code];
    saveMeetings(all);
    console.log(`[admin] meeting ${code} removed from ${clientIp(req)}`);
    return json(res, 200, { ok: true, code });
  }
  return json(res, 404, { error: 'not_found' });
}

// Who is in a room right now (shown on the pre-join screen).
async function roomInfo(_req, res, url) {
  const room = String(url.searchParams.get('room') || '').toLowerCase();
  if (!ROOM_RE.test(room)) return json(res, 400, { error: 'invalid_room' });
  if (!roomExists(room)) return json(res, 200, { room, exists: false, space: null, people: [] });
  const parts = humans(await rooms.listParticipants(room).catch(() => []));
  const space = loadSpaces().find((s) => s.slug === room) || null;
  json(res, 200, { room, exists: true, space: space && { name: space.name }, people: parts.map((p) => p.name || p.identity) });
}

// ---- chat: the server stores each message and relays it to the room ----
async function postChat(req, res) {
  const claims = await claimsFromAuth(req);
  if (!claims) return json(res, 401, { error: 'unauthorized' });
  const body = await readBody(req);
  const text = String(body.text || '').trim().slice(0, 2000);
  if (!text) return json(res, 400, { error: 'empty' });
  const room = claims.video.room;
  const msg = { id: crypto.randomBytes(6).toString('hex'), t: Date.now(), pid: claims.sub, name: claims.name || claims.sub, text };
  fs.appendFileSync(path.join(CHATS, `${room}.jsonl`), JSON.stringify(msg) + '\n');
  // The room may be empty (nobody connected); the message is still stored for the next visitor.
  await rooms.sendData(room, new TextEncoder().encode(JSON.stringify(msg)), DataPacket_Kind.RELIABLE, { topic: 'chat' })
    .catch(() => {});
  json(res, 200, msg);
}

async function getChat(req, res) {
  const room = await roomFromAuth(req);
  if (!room) return json(res, 401, { error: 'unauthorized' });
  const file = path.join(CHATS, `${room}.jsonl`);
  let msgs = [];
  if (fs.existsSync(file)) {
    msgs = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-200)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
  json(res, 200, { messages: msgs });
}

async function join(req, res) {
  const body = await readBody(req);
  const room = String(body.room || '').toLowerCase().trim();
  const name = String(body.name || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!ROOM_RE.test(room)) return json(res, 400, { error: 'invalid_room' });
  if (!roomExists(room)) return json(res, 404, { error: 'unknown_room' });
  if (!name) return json(res, 400, { error: 'invalid_name' });
  const identity = `u-${crypto.randomBytes(5).toString('hex')}`;
  const at = new AccessToken(KEY, SECRET, { identity, name, ttl: '8h' });
  at.addGrant({
    room, roomJoin: true, canPublish: true, canSubscribe: true,
    // no direct data packets: chat goes through the server and captions come from the agent,
    // so nobody can post fake captions or chat under someone else's name
    canPublishData: false, canUpdateOwnMetadata: true,
  });
  json(res, 200, { token: await at.toJwt(), identity, room });
}

// Make sure the captions agent is in the room (idempotent; it leaves by itself when idle).
async function captions(req, res) {
  const room = await roomFromAuth(req);
  if (!room) return json(res, 401, { error: 'unauthorized' });
  const parts = await rooms.listParticipants(room).catch(() => []);
  if (parts.some(isAgent)) return json(res, 200, { ok: true, state: 'running' });
  const last = recentDispatch.get(room) || 0;
  if (Date.now() - last < 20_000) return json(res, 200, { ok: true, state: 'starting' });
  recentDispatch.set(room, Date.now());
  await dispatch.createDispatch(room, AGENT);
  json(res, 200, { ok: true, state: 'starting' });
}

// ---- live context: short cards for the words the other side says (server/context.js) ----
const context = createContext({ dataDir: DATA, freqDir: path.join(ROOT, 'server', 'context', 'freq') });
// With OPENROUTER_API_KEY an AI model picks and explains the terms (server/context-ai.js); without it, Wikidata does.
const ai = createAiContext({ dataDir: DATA });
console.log(`context cards: ${ai ? `AI (${ai.model})` : 'Wikidata (no OPENROUTER_API_KEY)'}`);
const strList = (v, n, max) => (Array.isArray(v) ? v : []).slice(0, n).map((x) => String(x ?? '').slice(0, max));
const lineList = (v, n) => (Array.isArray(v) ? v : []).slice(-n).map((l) => ({ who: String(l?.who ?? '').slice(0, 60), text: String(l?.text ?? '').slice(0, 600) })).filter((l) => l.text.trim());

// The next card from the newest lines the reader heard: a glossary term first (instant), else a card the AI
// already wrote for one of the terms, else the AI's pick,
// else (no AI) the first candidate Wikidata explains. The words picked locally decide whether to ask at all:
// a line with no name, acronym or uncommon word costs nothing. busy: a limit was reached, ask later.
async function contextScan(req, res) {
  if (!(await claimsFromAuth(req))) return json(res, 401, { error: 'unauthorized' });
  const b = await readBody(req);
  const lines = lineList(b.lines, 4);
  const earlier = lineList(b.earlier, 3);
  const lang = String(b.lang || '');
  const to = String(b.to || '') || lang || 'en';
  const names = strList(b.names, 20, 60);
  const seen = new Set(strList(b.seen, 80, 80));
  const text = lines.map((l) => l.text).join(' ');
  const terms = context.extract(text, lang, names).filter((t) => !seen.has(t.key));
  for (const t of terms) {
    if (t.kind !== 'glossary') continue;
    const g = context.glossaryCard(t.text, to);
    if (g) return json(res, 200, { card: g });
  }
  if (!terms.length) return json(res, 200, { card: null });
  if (ai) {
    // a term the AI already explained to someone reading this language: no request
    for (const t of terms) { const c = ai.remembered(t.key, to); if (c) return json(res, 200, { card: c }); }
    const card = await ai.scan({ earlier, lines, to, names, seen: [...seen], about: context.profile.get(), glossary: context.glossary.list().map((e) => e.term) });
    if (card === undefined) return json(res, 200, { card: null, busy: true });
    return json(res, 200, { card: card && !seen.has(card.key) ? card : null, asked: true });
  }
  for (const t of terms.slice(0, 2)) {
    const card = await context.card({ text: t.text, kind: t.kind, lang, to, around: text });
    if (card === undefined) return json(res, 200, { card: null, busy: true });
    if (card && !seen.has(card.key)) return json(res, 200, { card });
  }
  json(res, 200, { card: null });
}

// The terms worth a card in one caption line (local work, no lookups).
async function contextTerms(req, res) {
  if (!(await claimsFromAuth(req))) return json(res, 401, { error: 'unauthorized' });
  const b = await readBody(req);
  json(res, 200, { terms: context.extract(String(b.text || ''), String(b.lang || ''), strList(b.names, 20, 60)).map(({ text, key, kind }) => ({ text, key, kind })) });
}

// The card for one term, or for a word someone clicked (word: true). busy: Wikimedia's limit, ask later.
async function contextCard(req, res) {
  if (!(await claimsFromAuth(req))) return json(res, 401, { error: 'unauthorized' });
  const b = await readBody(req);
  const a = { lang: String(b.lang || ''), to: String(b.to || ''), around: String(b.around || '').slice(0, 600) };
  let card;
  if (b.word && ai) {
    // a clicked word: the glossary, else the AI explains it as used in its line
    card = context.glossaryCard(String(b.text || ''), a.to)
      ?? await ai.explain({ word: String(b.text || ''), line: String(b.line || '').slice(0, 800), earlier: lineList(b.earlier, 3), to: a.to || a.lang || 'en', about: context.profile.get(), glossary: context.glossary.list().map((e) => e.term) });
  } else card = b.word ? await context.cardForWord({ q: String(b.text || ''), line: String(b.line || '').slice(0, 2000), ...a }) : await context.card({ text: String(b.text || ''), kind: String(b.kind || ''), ...a });
  json(res, 200, card === undefined ? { card: null, busy: true } : { card });
}

async function contextMore(req, res) {
  if (!(await claimsFromAuth(req))) return json(res, 401, { error: 'unauthorized' });
  const b = await readBody(req);
  const more = await context.more({ id: String(b.id || ''), to: String(b.to || '') });
  json(res, 200, more === undefined ? { more: null, busy: true } : { more });
}

// The glossary: this installation's own terms (products, deals, jargon), editable by anyone signed in.
const glossaryState = () => ({ entries: context.glossary.list(), about: context.profile.get() });
const asHttp = (fn) => { try { return fn(); } catch (e) { throw e.code ? new HttpError(e.code, e.message) : e; } };
async function postGlossary(req, res) {
  const b = await readBody(req);
  asHttp(() => context.glossary.upsert(b));
  json(res, 200, glossaryState());
}
async function deleteGlossary(req, res) {
  const b = await readBody(req);
  context.glossary.remove(String(b.term || ''));
  json(res, 200, glossaryState());
}
async function postAbout(req, res) {
  const b = await readBody(req);
  context.profile.set(String(b.about || ''));
  json(res, 200, glossaryState());
}

function transcript(req, res, url) {
  return roomFromAuth(req).then((room) => {
    if (!room) return json(res, 401, { error: 'unauthorized' });
    const file = path.join(TRANSCRIPTS, `${room}.jsonl`);
    const since = Number(url.searchParams.get('since') || 0);
    let rows = [];
    if (fs.existsSync(file)) {
      rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
        .map((l) => { try { return JSON.parse(l); } catch { return null; } })
        .filter((r) => r && r.t >= since);
    }
    if (url.searchParams.get('format') === 'json') return json(res, 200, { room, lines: rows });
    const fmt = (t) => new Date(t).toISOString().slice(11, 19);
    const text = rows.map((r) => `[${fmt(r.t)}] ${r.name}: ${r.text}`).join('\n') + '\n';
    res.writeHead(200, {
      'content-type': 'text/plain; charset=utf-8',
      'content-disposition': `attachment; filename="transcript-${room}.txt"`,
      'cache-control': 'no-store',
    });
    res.end(text);
  });
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

/** rel is the path after BASE, e.g. "/assets/index-x.js". Unknown paths get the SPA's index.html. */
function serveStatic(req, res, rel, { publicFile = false } = {}) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { res.writeHead(400); return res.end(); }
  if (decoded.includes('\0')) { res.writeHead(400); return res.end(); }
  let file = path.resolve(WEB, '.' + path.posix.normalize('/' + decoded));
  if (file !== WEB && !file.startsWith(WEB + path.sep)) { res.writeHead(400); return res.end(); }
  if (path.basename(file).startsWith('.')) file = WEB; // no dotfiles
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (publicFile) { res.writeHead(404); return res.end(); }
    file = path.join(WEB, 'index.html');
  }
  if (!fs.existsSync(file)) { res.writeHead(503); return res.end('site not built'); }
  const ext = path.extname(file);
  const immutable = decoded.startsWith('/assets/') && file !== path.join(WEB, 'index.html');
  // private: behind the password, so no shared cache (Cloudflare) may keep a copy
  res.writeHead(200, {
    'content-type': TYPES[ext] || 'application/octet-stream',
    'cache-control': publicFile ? 'public, max-age=86400' : immutable ? 'private, max-age=31536000, immutable' : 'private, no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

// ---- password screen ----
const NEXT_RE = /^[a-z0-9-]{3,60}$/;
const cleanNext = (v) => { const s = String(v || '').toLowerCase(); return NEXT_RE.test(s) && ROOM_RE.test(s) ? s : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sendLogin(req, res, status, o) {
  securityHeaders(req, res, LOGIN_CSP);
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : loginPage({ base: `${BASE}/`, ...o }));
}

async function postLogin(req, res) {
  const ip = clientIp(req);
  if (!sameOrigin(req)) return sendLogin(req, res, 403, { error: 'blocked' });
  if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] || '')) return sendLogin(req, res, 415, { error: 'blocked' });
  const form = new URLSearchParams(await readRaw(req, 2048));
  const next = cleanNext(form.get('next'));
  const wait = lockedFor(ip);
  if (wait) return sendLogin(req, res, 429, { next, lockedMin: Math.ceil(wait / 60_000) });
  if (underAttack()) await sleep(3000);
  const password = form.get('password') || '';
  const ok = password.length > 0 && password.length <= LIMITS.MAX_PASSWORD
    ? await withSlot(() => verifyPassword(password, PASS_HASH))
    : false;
  if (ok === null) return sendLogin(req, res, 503, { next, error: 'busy' });
  if (!ok) {
    recordFailure(ip);
    console.warn(`login failed from ${ip}`);
    const lockedNow = lockedFor(ip);
    return sendLogin(req, res, lockedNow ? 429 : 401, lockedNow ? { next, lockedMin: Math.ceil(lockedNow / 60_000) } : { next, error: 'wrong' });
  }
  recordSuccess(ip);
  const s = makeSession(SESSION_SECRET, PASS_HASH, SESSION_TTL);
  res.setHeader('set-cookie', `${COOKIE}=${s.value}; Path=${BASE}/; Max-Age=${Math.floor(SESSION_TTL / 1000)}; HttpOnly; Secure; SameSite=Lax`);
  redirect(res, `${BASE}/${next || ''}`);
}

function logout(req, res) {
  if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
  res.setHeader('set-cookie', `${COOKIE}=; Path=${BASE}/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  redirect(res, `${BASE}/login`);
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const pathname = url.pathname;
  try {
    securityHeaders(req, res);
    if (pathname === '/' && !req.headers['x-forwarded-proto']) return redirect(res, `${BASE}/`, 302); // local convenience
    if (pathname === BASE) return redirect(res, `${BASE}/${url.search}`, 301);
    if (!pathname.startsWith(`${BASE}/`)) { res.writeHead(404); return res.end(); }
    const p = pathname.slice(BASE.length); // "/..." below the prefix
    const authed = hasSession(req);

    // --- open to everyone: the password screen and what it needs ---
    if (p === '/login') {
      if (req.method === 'POST') return await postLogin(req, res);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD, POST' }); return res.end(); }
      if (authed) return redirect(res, `${BASE}/${cleanNext(url.searchParams.get('next')) || ''}`);
      return sendLogin(req, res, 200, { next: cleanNext(url.searchParams.get('next')), error: url.searchParams.get('e') === 'expired' ? 'expired' : null });
    }
    if (p === '/logout' && req.method === 'POST') return logout(req, res);
    if (PUBLIC_FILES.has(p) && (req.method === 'GET' || req.method === 'HEAD')) return serveStatic(req, res, p, { publicFile: true });

    // --- the SokkerPRO admin, with its own key (nginx also lets only the monstrão reach it) ---
    if (p.startsWith('/api/admin/')) return await admin(req, res, p);

    // --- everything else needs the session ---
    if (!authed) {
      if (p.startsWith('/api/') || p.startsWith('/lk/')) return json(res, 401, { error: 'login_required' });
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(401); return res.end(); }
      const code = cleanNext(p.slice(1));
      return redirect(res, `${BASE}/login${code ? `?next=${code}` : ''}`);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) return json(res, 403, { error: 'cross_site' });

    // LiveKit signaling over HTTP: only the rtc endpoints (never its admin API)
    if (p.startsWith('/lk/')) {
      if (!/^\/lk\/rtc(\/|$|\?)/.test(p)) return json(res, 404, { error: 'not_found' });
      req.url = req.url.slice(`${BASE}/lk`.length);
      return proxy.web(req, res);
    }
    if (p === '/api/join' && req.method === 'POST') return await join(req, res);
    if (p === '/api/captions' && req.method === 'POST') return await captions(req, res);
    if (p === '/api/transcript' && req.method === 'GET') return await transcript(req, res, url);
    if (p === '/api/room' && req.method === 'GET') return await roomInfo(req, res, url);
    if (p === '/api/spaces' && req.method === 'GET') return await listSpaces(req, res);
    if (p === '/api/spaces' && req.method === 'POST') return await createSpace(req, res);
    if (p === '/api/chat' && req.method === 'POST') return await postChat(req, res);
    if (p === '/api/chat' && req.method === 'GET') return await getChat(req, res);
    if (p === '/api/context/terms' && req.method === 'POST') return await contextTerms(req, res);
    if (p === '/api/context/scan' && req.method === 'POST') return await contextScan(req, res);
    if (p === '/api/context/card' && req.method === 'POST') return await contextCard(req, res);
    if (p === '/api/context/more' && req.method === 'POST') return await contextMore(req, res);
    if (p === '/api/glossary' && req.method === 'GET') return json(res, 200, glossaryState());
    if (p === '/api/glossary' && req.method === 'POST') return await postGlossary(req, res);
    if (p === '/api/glossary/delete' && req.method === 'POST') return await deleteGlossary(req, res);
    if (p === '/api/glossary/about' && req.method === 'POST') return await postAbout(req, res);
    if (p === '/api/health') return json(res, 200, { ok: true });
    if (p.startsWith('/api/')) return json(res, 404, { error: 'not_found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, p);
  } catch (e) {
    if (e instanceof HttpError) { if (!res.headersSent) json(res, e.code, { error: e.message }); return; }
    console.error(req.method, pathname, e?.message || e);
    if (!res.headersSent) json(res, 500, { error: 'server_error' });
  }
});

// WebSocket: LiveKit signaling only, with a session and from our own pages
server.on('upgrade', (req, socket, head) => {
  let p = '';
  try { p = new URL(req.url, 'http://x').pathname; } catch { /* bad url */ }
  if (!p.startsWith(`${BASE}/lk/rtc`) || !hasSession(req) || !sameOrigin(req)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  req.url = req.url.slice(`${BASE}/lk`.length);
  proxy.ws(req, socket, head);
});

server.headersTimeout = 15_000;
server.requestTimeout = 30_000;
server.listen(PORT, HOST, () => console.log(`calls server on http://${HOST}:${PORT}`));
