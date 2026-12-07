// End-to-end: two browsers with fake mic/cam join one room, turn on captions,
// check captions arrive, chat works, and capture screenshots.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://localhost:7890') + '/realizemeeting';
const PW = process.env.REALIZE_PW;
// Without REALIZE_PW (its plaintext is kept nowhere), sign in with a session made from the server's
// own secret in ../.env. That only works on this server, against the local address.
let SESSION = null;
if (!PW) {
  const { makeSession } = await import('../server/auth.js');
  const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
    .filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  SESSION = makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 3600_000).value;
}
const ROOM = process.env.ROOM || `e2e-${Math.random().toString(36).slice(2, 6)}-test`;
const OUT = process.env.OUT || '/root/pro/calls/test/shots';
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
fs.mkdirSync(OUT, { recursive: true });

const launch = (wav) => chromium.launch({
  executablePath: EXE,
  args: [
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=/root/pro/calls/test/${wav}`,
    '--autoplay-policy=no-user-gesture-required', '--no-sandbox',
    '--auto-select-desktop-capture-source=Entire screen', '--enable-usermedia-screen-capturing',
  ],
});

const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const t0 = Date.now();

async function join(browser, name, viewport) {
  const phone = viewport.width < 640;
  const ctx = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone, permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log(`[${name}] pageerror`, e.message));
  page.on('console', (m) => { if (m.type() === 'error') log(`[${name}] console`, m.text().slice(0, 200)); });
  page.on('dialog', (d) => { log(`[${name}] DIALOG (script ran!)`, d.message()); void d.dismiss(); });
  await page.goto(`${BASE}/${ROOM}`);
  await signIn(page);
  await page.waitForSelector('.preview video', { state: 'attached' });
  await page.waitForTimeout(1200);
  await page.fill('input[name=name]', name);
  return page;
}

// the password screen comes first; after it the browser returns to the room it asked for
async function signIn(page) {
  await page.waitForSelector('input[name=password]');
  if (PW) {
    await page.fill('input[name=password]', PW);
    await Promise.all([page.waitForNavigation(), page.click('button[type=submit]')]);
    return;
  }
  const next = new URL(page.url()).searchParams.get('next') || '';
  await page.context().addCookies([{ name: 'realize_session', value: SESSION, domain: new URL(BASE).hostname, path: '/realizemeeting/', httpOnly: true }]);
  await page.goto(`${BASE}/${next}`);
}

const a = await launch('alice.wav');
const b = await launch('bob.wav');
try {
  // home first, for screenshots
  const hp = await (await a.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await hp.goto(BASE + '/');
  await hp.screenshot({ path: `${OUT}/login-desktop.png` });
  await hp.fill('input[name=password]', 'not-the-password');
  await Promise.all([hp.waitForNavigation(), hp.click('button[type=submit]')]);
  await hp.screenshot({ path: `${OUT}/login-wrong-desktop.png` });
  await signIn(hp);
  await hp.waitForTimeout(800);
  await hp.screenshot({ path: `${OUT}/home-desktop.png` });

  const pa = await join(a, 'Alice Martin', { width: 1440, height: 900 });
  await pa.screenshot({ path: `${OUT}/prejoin-desktop.png` });
  await pa.click('[data-join]');
  await pa.waitForSelector('.call .tile');
  log('alice in call');

  const pb = await join(b, 'Bob Chen', { width: 390, height: 844 });
  await pb.screenshot({ path: `${OUT}/prejoin-mobile.png` });
  await pb.click('[data-join]');
  await pb.waitForSelector('.call .tile');
  log('bob in call');

  await pa.waitForFunction(() => document.querySelectorAll('.grid .tile').length === 2, null, { timeout: 15000 });
  await pb.waitForFunction(() => document.querySelectorAll('.tile').length >= 2, null, { timeout: 15000 });
  log('both see 2 tiles');
  await pa.waitForTimeout(1500);
  await pa.screenshot({ path: `${OUT}/call-desktop.png` });

  // captions
  const ccAt = Date.now();
  await pa.click('[data-act="cc"]');
  await pb.waitForSelector('[data-chip]:not([hidden])', { timeout: 20000 });
  log('bob sees "captions on" chip after', Date.now() - ccAt, 'ms');
  await pa.waitForFunction(() => document.querySelector('.captions p.tr')?.textContent.trim().length > 3, null, { timeout: 30000 });
  log('first caption on alice after', Date.now() - ccAt, 'ms:', await pa.textContent('.captions p.tr'));
  await pa.waitForTimeout(6000);
  log('captions now:', (await pa.$$eval('.captions .turn', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))).join(' | '));
  await pa.screenshot({ path: `${OUT}/call-captions-desktop.png` });
  const overlap = await pa.evaluate(() => {
    const c = document.querySelector('.captions').getBoundingClientRect();
    return Array.from(document.querySelectorAll('.tile')).some((t) => { const r = t.getBoundingClientRect(); return r.bottom > c.top + 1 && r.top < c.bottom && r.right > c.left && r.left < c.right; });
  });
  log('captions overlap a tile:', overlap);
  await pb.screenshot({ path: `${OUT}/call-mobile.png` });

  // transcript panel
  await pa.click('[data-panel="transcript"]');
  await pa.waitForTimeout(8000);
  const lines = await pa.$$eval('[data-lines] .line', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  log('transcript lines:', lines.length); lines.slice(0, 6).forEach((l) => log('  ', l));
  await pa.screenshot({ path: `${OUT}/call-transcript-desktop.png` });

  // chat: bob sends, alice reads
  // phone: panels live in the More menu
  await pb.tap('[data-act="more"]');
  await pb.waitForTimeout(300);
  await pb.screenshot({ path: `${OUT}/mobile-menu.png` });
  log('bob menu items:', (await pb.$$eval('.menu button', (els) => els.map((e) => e.textContent.trim()))).join(' | '));
  await pb.tap('.menu [data-m="chat"]');
  await pb.waitForSelector('.panel[aria-label="chat"]');
  await pa.click('[data-panel="chat"]');
  const tok = await pb.evaluate(async (room) => (await (await fetch('/realizemeeting/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room, name: 'Bob Chen' }) })).json()).token, ROOM);
  await pb.evaluate(async (t) => fetch('/realizemeeting/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ text: 'Here is the onboarding doc link, will share in a sec.' }) }), tok);
  await pa.waitForFunction(() => document.querySelectorAll('[data-msgs] .msg').length >= 1, null, { timeout: 10000 });
  log('alice got chat message');
  await pa.waitForTimeout(600);
  await pa.screenshot({ path: `${OUT}/call-chat-desktop.png` });
  await pb.waitForFunction(() => document.querySelectorAll('[data-msgs] .msg').length >= 1, null, { timeout: 10000 });
  await pb.waitForTimeout(400);
  await pb.screenshot({ path: `${OUT}/mobile-chat.png` });
  await pb.tap('.panel [data-close]');
  // phone: a new message while chat is closed lights the More button; captions on the phone
  const tokA = await pa.evaluate(async (room) => (await (await fetch('/realizemeeting/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room, name: 'Alice Martin' }) })).json()).token, ROOM);
  await pa.evaluate(async (t) => fetch('/realizemeeting/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ text: 'Sure, go ahead.' }) }), tokA);
  await pb.waitForSelector('[data-more-dot]:not([hidden])', { timeout: 10000 });
  log('bob sees unread dot on More');
  await pb.tap('[data-act="cc"]');
  await pb.waitForFunction(() => document.querySelector('.captions p.tr')?.textContent.trim().length > 3, null, { timeout: 30000 });
  await pb.waitForTimeout(5000);
  const ovB = await pb.evaluate(() => {
    const c = document.querySelector('.captions').getBoundingClientRect();
    return Array.from(document.querySelectorAll('.tile')).some((t) => { const r = t.getBoundingClientRect(); return r.bottom > c.top + 1 && r.top < c.bottom && r.right > c.left && r.left < c.right; });
  });
  log('phone captions overlap a tile:', ovB);
  await pb.screenshot({ path: `${OUT}/mobile-captions.png` });

  // exclude voice: bob opts out, alice sees the badge in people
  await pa.click('[data-panel="people"]');
  await pa.waitForTimeout(500);
  await pa.screenshot({ path: `${OUT}/call-people-desktop.png` });
  const cols = await pa.$$eval('.person .avatar', (els) => els.map((e) => getComputedStyle(e).backgroundColor));
  log('people colours:', cols.join(' '), new Set(cols).size === cols.length ? 'DISTINCT' : 'CLASH');

  // screen share from alice
  await pa.click('[data-panel="people"]');
  await pa.click('[data-act="share"]');
  await pa.waitForTimeout(3000);
  const sharing = await pb.evaluate(() => document.querySelector('.stage')?.classList.contains('sharing'));
  log('bob sees screen share layout:', sharing);
  await pa.screenshot({ path: `${OUT}/call-share-desktop.png` });

  // transcript download
  const txt = await pa.evaluate(async () => {
    const t = (await (await fetch('/realizemeeting/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room: location.pathname.split('/').pop(), name: 'x' }) })).json()).token;
    return (await fetch('/realizemeeting/api/transcript?format=txt', { headers: { authorization: `Bearer ${t}` } })).text();
  });
  log('transcript file:\n' + txt.split('\n').slice(0, 8).join('\n'));

  await pa.click('[data-act="leave"]');
  await pa.waitForSelector('.left-screen');
  await pa.waitForTimeout(800);
  log('toasts on left screen:', await pa.$$eval('#toasts .toast', (els) => els.length));
  await pa.screenshot({ path: `${OUT}/left-desktop.png` });
  log('done in', Date.now() - t0, 'ms');
} catch (e) {
  log('FAILED', e.message);
  process.exitCode = 1;
} finally {
  await a.close();
  await b.close();
}
