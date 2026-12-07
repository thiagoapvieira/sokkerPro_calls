// Context cards in a real call: Ana talks (ctx-ana.wav: Betano, Malta, KYC, "Green Plan"), Bruno has context
// cards on with captions off and reads in Portuguese. Checks the cards come, "More", "I know this", the pause
// between cards, a word clicked in the captions, the phone layout, and the glossary page.
// Adds a test term ("Green Plan") to the glossary and removes it at the end.   node context-e2e.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { makeSession } from '../server/auth.js';

const OUT = new URL('./shots/context', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const session = makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 3600_000).value;
const BASE = process.env.BASE || 'http://localhost:7890/realizemeeting';
const ROOM = `ctx-${Math.random().toString(36).slice(2, 6)}-test`;
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`, ...a);
let fails = 0;
const check = (label, ok, extra = '') => { log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? `  ${extra}` : ''}`); if (!ok) fails++; };

const api = (path, body) => fetch(`${BASE}/${path}`, { method: body ? 'POST' : 'GET', headers: { cookie: `realize_session=${session}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json());
const TEST_TERM = 'Green Plan';
await api('api/glossary', { term: TEST_TERM, kind: 'Our plan', text: 'The partner plan: live data, alerts and a dedicated manager, billed monthly.', lang: 'en' });

const browsers = [];
async function person(name, wav, { w = 1440, hh = 900, read = '' } = {}) {
  const b = await chromium.launch({ executablePath: EXE, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  browsers.push(b);
  const ctx = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: w, height: hh } });
  await ctx.addCookies([{ name: 'realize_session', value: session, domain: 'localhost', path: '/realizemeeting/', httpOnly: true }]);
  await ctx.addInitScript(([r]) => { localStorage.setItem('realize.captions', '0'); localStorage.setItem('realize.context', '0'); localStorage.removeItem('realize.ctxKnown'); if (r) localStorage.setItem('realize.captionLang', r); }, [read]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log(name, 'PAGE ERROR', e.message));
  p.on('console', (m) => { if (m.type() === 'error') log(name, 'console', m.text().slice(0, 160)); });
  await p.goto(`${BASE}/${ROOM}`);
  await p.waitForSelector('.preview video', { state: 'attached' });
  await p.fill('.ready input[name=name]', name);
  await p.click('[data-join]');
  await p.waitForSelector('.call .tile');
  return p;
}
const cardInfo = (p) => p.evaluate(() => [...document.querySelectorAll('.ctx-card:not(.out)')].map((c) => ({
  eye: c.querySelector('.ctx-eye')?.textContent, title: c.querySelector('.ctx-title')?.textContent, desc: c.querySelector('.ctx-desc')?.textContent || '',
  text: c.querySelector('.ctx-text')?.textContent || '', lang: c.lang, more: !!c.querySelector('[data-more]'), src: c.querySelector('.ctx-src')?.textContent,
})));

try {
  const bruno = await person('Bruno', new URL('./silence.wav', import.meta.url).pathname, { read: 'pt' });
  await bruno.click('[data-act="ctx"]');
  check('context button turns on', (await bruno.getAttribute('[data-act="ctx"]', 'aria-pressed')) === 'true');
  check('captions stay off', (await bruno.getAttribute('[data-act="cc"]', 'aria-pressed')) === 'false');
  const ana = await person('Ana Souza', new URL('./ctx-ana.wav', import.meta.url).pathname);
  log('Ana joined and talks');
  await ana.waitForSelector('[data-chip]:not([hidden])', { timeout: 15000 }).then(() => check('Ana sees that speech is transcribed', true)).catch(() => check('Ana sees that speech is transcribed', false));

  // the first card
  await bruno.waitForSelector('.ctx-card', { timeout: 45000 });
  const first = (await cardInfo(bruno))[0];
  log('first card:', JSON.stringify(first));
  check('a card came', !!first?.title);
  await bruno.waitForTimeout(700);
  await bruno.screenshot({ path: `${OUT}/a-first-card.png` });
  check('no cards on the speaker’s own screen', (await ana.$$('.ctx-card')).length === 0);

  // hovering holds it
  await bruno.hover('.ctx-card .ctx-title');
  check('hover holds the card', await bruno.evaluate(() => document.querySelector('.ctx-card')?.classList.contains('held')));

  // More (an AI or Wikidata card), else "I know this" straight away
  if (first.more) {
    await bruno.click('.ctx-card [data-more]');
    await bruno.waitForSelector('.ctx-card .ctx-more:not([hidden])', { timeout: 10000 });
    const m = await bruno.evaluate(() => ({ text: document.querySelector('.ctx-more p')?.textContent?.slice(0, 160), href: document.querySelector('.ctx-more a')?.href, src: document.querySelector('.ctx-card .ctx-src')?.textContent }));
    log('More:', JSON.stringify(m));
    check('More shows more (an AI card its own text, a Wikidata card the article opening and a link)', !!m.text && (m.src === 'AI' || !!m.href));
    await bruno.screenshot({ path: `${OUT}/b-more.png` });
  }
  await bruno.mouse.move(10, 10);
  await bruno.click('.ctx-card [data-known]');
  await bruno.waitForTimeout(400);
  check('"I know this" closes the card', (await bruno.$$('.ctx-card:not(.out)')).length === 0);
  const known = await bruno.evaluate(() => JSON.parse(localStorage.getItem('realize.ctxKnown') || '[]'));
  check('and remembers the term', known.length === 1, JSON.stringify(known));

  // the next card waits for the quiet stretch (20 s)
  const closedAt = Date.now();
  await bruno.waitForSelector('.ctx-card:not(.out)', { timeout: 70000 });
  const second = (await cardInfo(bruno))[0];
  log('second card after', ((Date.now() - closedAt) / 1000).toFixed(1), 's:', JSON.stringify(second));
  check('second card waited the quiet stretch', Date.now() - closedAt >= 19000);
  check('never the same term twice', second.title !== first.title);
  await bruno.screenshot({ path: `${OUT}/c-second-card.png` });
  await bruno.click('.ctx-card [data-x]');

  // captions on, click a word
  await bruno.click('[data-act="cc"]');
  const word = 'Malta';
  await bruno.waitForFunction((w) => [...document.querySelectorAll('[data-feed] p.tr')].some((p) => p.textContent.includes(w)), word, { timeout: 45000 });
  const pt = await bruno.evaluate((w) => {
    const p = [...document.querySelectorAll('[data-feed] p.tr')].find((x) => x.textContent.includes(w));
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent.indexOf(w);
      if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 3); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
    }
    return null;
  }, word);
  await bruno.mouse.click(pt.x, pt.y);
  await bruno.waitForFunction((w) => document.querySelector('.ctx-card:not(.out) .ctx-title')?.textContent.toLowerCase().includes(w.toLowerCase()), word, { timeout: 15000 })
    .then(() => check(`clicking "${word}" in the captions opens its card`, true)).catch(() => check(`clicking "${word}" in the captions opens its card`, false));
  log('clicked card:', JSON.stringify((await cardInfo(bruno))[0]));
  await bruno.waitForTimeout(700);
  await bruno.screenshot({ path: `${OUT}/d-clicked-word.png` });

  // phone layout
  await bruno.setViewportSize({ width: 390, height: 844 });
  await bruno.waitForTimeout(800);
  await bruno.screenshot({ path: `${OUT}/e-phone.png` });
  const fit = await bruno.evaluate(() => { const c = document.querySelector('.ctx-card')?.getBoundingClientRect(); return c && { l: c.left, r: c.right, t: c.top, w: innerWidth }; });
  check('card fits the phone screen', !!fit && fit.l >= 0 && fit.r <= fit.w, JSON.stringify(fit));

  // the glossary page
  const gp = await bruno.context().newPage();
  await gp.setViewportSize({ width: 1440, height: 1000 });
  await gp.goto(`${BASE}/glossary`);
  await gp.waitForSelector('.gl-item');
  await gp.fill('input[name=term]', 'SokkerPRO');
  await gp.fill('input[name=kind]', 'Our product');
  await gp.fill('textarea[name=text]', 'Live scores, stats and alerts for football fans and bettors.');
  await gp.waitForTimeout(400);
  await gp.screenshot({ path: `${OUT}/f-glossary.png`, fullPage: true });
  await gp.setViewportSize({ width: 390, height: 844 });
  await gp.waitForTimeout(400);
  await gp.screenshot({ path: `${OUT}/g-glossary-phone.png`, fullPage: true });
  check('glossary lists the test term', (await gp.textContent('.gl-list')).includes(TEST_TERM));
} catch (e) {
  fails++;
  log('ERROR', e.message);
} finally {
  await api('api/glossary/delete', { term: TEST_TERM });
  for (const b of browsers) await b.close().catch(() => {});
  log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
}
