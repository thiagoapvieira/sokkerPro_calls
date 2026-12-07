// Attacks the password gate and the server the way an outsider would. Run against the local server:
//   REALIZE_PW='...' node attack.mjs
// Each check prints PASS/FAIL; the exit code is 1 if anything failed.
import net from 'node:net';

const B = process.env.BASE || 'http://127.0.0.1:7890';
const PW = process.env.REALIZE_PW;
if (!PW) { console.error('set REALIZE_PW'); process.exit(2); }
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };
const ipN = () => `10.66.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

async function login(pw, { ip = ipN(), origin = B, ct = 'application/x-www-form-urlencoded', next = '', site } = {}) {
  const body = new URLSearchParams({ password: pw, ...(next ? { next } : {}) }).toString();
  const headers = { 'content-type': ct, 'x-real-ip': ip };
  if (origin) headers.origin = origin;
  if (site) headers['sec-fetch-site'] = site;
  return fetch(`${B}/realizemeeting/login`, { method: 'POST', body, headers, redirect: 'manual' });
}

// --- wrong password, lockout, limits ---
let r = await login('wrong-password');
check('wrong password is refused', r.status === 401 && !r.headers.get('set-cookie'));
const lockIp = ipN();
const codes = [];
for (let i = 0; i < 7; i++) codes.push((await login('nope' + i, { ip: lockIp })).status);
check('5 wrong tries lock the IP', codes.slice(0, 4).every((c) => c === 401) && codes.slice(4).every((c) => c === 429), codes.join(','));
r = await login(PW, { ip: lockIp });
check('a locked IP stays locked even with the right password', r.status === 429 && !r.headers.get('set-cookie'));
r = await login('x'.repeat(5000));
check('huge password body is refused', r.status === 413 || r.status === 401 || r.status === 400, String(r.status));

// --- CSRF on the login form ---
r = await login(PW, { origin: 'https://evil.example' });
check('login from another site is blocked', r.status === 403 && !r.headers.get('set-cookie'));
r = await login(PW, { origin: null, site: 'cross-site' });
check('cross-site fetch metadata is blocked', r.status === 403);
r = await login(PW, { ct: 'text/plain' });
check('non-form content type is refused', r.status === 415);

// --- reflected input and redirects ---
r = await fetch(`${B}/realizemeeting/login?next=%22%3E%3Cscript%3Ealert(1)%3C/script%3E&e=%3Cb%3Ex`);
let html = await r.text();
check('next/e are not reflected as HTML', !html.includes('<script>alert') && !html.includes('<b>x'));
for (const evil of ['//evil.example', 'https://evil.example', '/\\evil.example', '..%2f..%2f', 'abc-defg-hij/../../x']) {
  r = await login(PW, { next: evil });
  const loc = r.headers.get('location') || '';
  check(`no open redirect via next=${evil}`, r.status === 303 && loc === '/realizemeeting/', loc);
}
r = await login(PW, { next: 'abc-defg-hij' });
check('valid next returns to the room', r.headers.get('location') === '/realizemeeting/abc-defg-hij');

// --- the session cookie ---
const sc = r.headers.get('set-cookie') || '';
check('cookie is HttpOnly, Secure, SameSite=Lax, scoped to /realizemeeting/', /HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Lax/.test(sc) && /Path=\/realizemeeting\//.test(sc));
const cookie = sc.split(';')[0];
const authed = (path, init = {}) => fetch(B + path, { ...init, redirect: 'manual', headers: { cookie, ...(init.headers || {}) } });
r = await authed('/realizemeeting/api/spaces');
check('a real session opens the API', r.status === 200);
const [name, val] = cookie.split('=');
const parts = val.split('.');
const forged = [
  `${name}=v1.${Date.now() + 9e8}.${parts[2]}.${parts[3]}`, // longer expiry, same signature
  `${name}=${parts.slice(0, 3).join('.')}.${'A'.repeat(43)}`, // made-up signature
  `${name}=v1.${Date.now() - 1000}.${parts[2]}.${parts[3]}`, // expired
  `${name}=${val}x`, `${name}=`, `${name}=../../etc/passwd`,
];
let allRefused = true;
for (const c of forged) { const x = await fetch(`${B}/realizemeeting/api/spaces`, { headers: { cookie: c } }); if (x.status !== 401) allRefused = false; }
check('forged, edited or expired cookies are refused', allRefused);

// --- path traversal and hidden files (with a valid session) ---
for (const p of ['/realizemeeting/../.env', '/realizemeeting/%2e%2e/%2e%2e/.env', '/realizemeeting/..%2f..%2f.env', '/realizemeeting/%2e%2e%2f%2e%2e%2fserver%2fserver.js', '/realizemeeting/.env', '/realizemeeting/%00']) {
  r = await authed(p);
  const t = await r.text();
  check(`no file leak via ${p}`, !/LIVEKIT_API_SECRET|SONIOX|REALIZE_PASS_HASH|createServer/.test(t), String(r.status));
}

// --- LiveKit: only signaling, never its admin API; WebSocket needs session + our origin ---
r = await authed('/realizemeeting/lk/twirp/livekit.RoomService/ListRooms', { method: 'POST', headers: { origin: B, 'content-type': 'application/json' }, body: '{}' });
check('LiveKit admin API is not reachable', r.status === 404);
r = await fetch(`${B}/realizemeeting/lk/rtc/validate`);
check('signaling without a session is refused', r.status === 401);
const wsTry = (headers) => new Promise((resolve) => {
  const u = new URL(B);
  const s = net.connect(Number(u.port || 80), u.hostname, () => {
    s.write(`GET /realizemeeting/lk/rtc?access_token=x HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n${headers}\r\n`);
  });
  let buf = '';
  s.on('data', (d) => { buf += d; s.end(); });
  s.on('close', () => resolve(buf.split('\r\n')[0]));
  s.setTimeout(3000, () => s.destroy());
});
check('WebSocket without a session is refused', /403/.test(await wsTry('')));
check('WebSocket from another site is refused', /403/.test(await wsTry(`Cookie: ${cookie}\r\nOrigin: https://evil.example\r\n`)));

// --- API CSRF and input checks (with a session) ---
r = await authed('/realizemeeting/api/spaces', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"name":"evil"}' });
check('API write from another site is blocked', r.status === 403);
r = await authed('/realizemeeting/api/spaces', { method: 'POST', headers: { origin: B, 'content-type': 'text/plain' }, body: '{"name":"evil"}' });
check('API write without JSON content type is refused', r.status === 415);
r = await authed('/realizemeeting/api/join', { method: 'POST', headers: { origin: B, 'content-type': 'application/json' }, body: '{"room":"../../etc","name":"x"}' });
check('room names are validated', r.status === 400);
r = await authed('/realizemeeting/api/join', { method: 'POST', headers: { origin: B, 'content-type': 'application/json' }, body: JSON.stringify({ room: 'abc-defg-hij', name: 'Eve‮\u0000<img src=x onerror=alert(1)>' }) });
const j = await r.json();
const claims = JSON.parse(Buffer.from(j.token.split('.')[1], 'base64url').toString());
check('join token cannot publish raw data packets', claims.video && claims.video.canPublishData === false);
check('control characters are stripped from names', !/[\u0000‮]/.test(claims.name), JSON.stringify(claims.name));
// a space name made of short words used to send the server into an endless loop
const t0 = Date.now();
r = await authed('/realizemeeting/api/spaces', { method: 'POST', headers: { origin: B, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'a b c' }), signal: AbortSignal.timeout(3000) }).catch(() => ({ status: 0 }));
const made = r.status === 201 || r.status === 200 ? await r.json() : null;
check('odd space names cannot freeze the server', !!made && Date.now() - t0 < 3000, made?.slug);
if (made) console.log('      (test space left behind: ' + made.slug + ')');
r = await authed('/realizemeeting/api/chat', { headers: { authorization: 'Bearer forged.token.here' } });
check('chat rejects a forged room token', r.status === 401);

// --- headers ---
r = await fetch(`${B}/realizemeeting/login`);
const csp = r.headers.get('content-security-policy') || '';
check('login page CSP forbids scripts and framing', /default-src 'none'/.test(csp) && /frame-ancestors 'none'/.test(csp) && !/script-src/.test(csp));
check('login page is never cached', /no-store/.test(r.headers.get('cache-control') || ''));
r = await authed('/realizemeeting/');
check('app CSP allows only own scripts', /script-src 'self'(;|$)/.test(r.headers.get('content-security-policy') || ''));
check('app allows camera/mic only for itself', /camera=\(self\)/.test(r.headers.get('permissions-policy') || ''));
check('app pages are private to the browser', /private/.test(r.headers.get('cache-control') || ''));
check('framing is denied', r.headers.get('x-frame-options') === 'DENY');

// --- logout ---
r = await authed('/realizemeeting/logout', { method: 'POST', headers: { origin: B } });
check('logout clears the cookie', r.status === 303 && /Max-Age=0/.test(r.headers.get('set-cookie') || ''));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
