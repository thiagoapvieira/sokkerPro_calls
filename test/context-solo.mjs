// Context cards when you're alone in the call (trying it out): your own words make cards, marked "You mentioned".
// Then someone joins, and your own words stop making cards.   node context-solo.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { makeSession } from '../server/auth.js';

const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const session = makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 3600_000).value;
const BASE = process.env.BASE || 'http://localhost:7890/realizemeeting';
const ROOM = `solo-${Math.random().toString(36).slice(2, 6)}-test`;
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`, ...a);
let fails = 0;
const check = (label, ok, extra = '') => { log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? `  ${extra}` : ''}`); if (!ok) fails++; };
const browsers = [];
async function person(name, wav, ctxOn) {
  const b = await chromium.launch({ executablePath: EXE, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  browsers.push(b);
  const ctx = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'realize_session', value: session, domain: 'localhost', path: '/realizemeeting/', httpOnly: true }]);
  await ctx.addInitScript(([on]) => { localStorage.setItem('realize.captions', '0'); localStorage.setItem('realize.context', on ? '1' : '0'); localStorage.removeItem('realize.ctxKnown'); }, [ctxOn]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log(name, 'PAGE ERROR', e.message));
  await p.goto(`${BASE}/${ROOM}`);
  await p.waitForSelector('.preview video', { state: 'attached' });
  await p.fill('.ready input[name=name]', name);
  await p.click('[data-join]');
  await p.waitForSelector('.call .tile');
  return p;
}
try {
  const ana = await person('Ana', new URL('./ctx-ana.wav', import.meta.url).pathname, true);
  log('Ana alone, context cards on');
  await ana.evaluate(() => {
    window.__cards = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('ctx-card')) window.__cards.push({ t: Date.now(), eye: n.querySelector('.ctx-eye').textContent, title: n.querySelector('.ctx-title').textContent }); })
      .observe(document.querySelector('[data-ctx]'), { childList: true });
  });
  await ana.waitForSelector('.ctx-card', { timeout: 45000 }).catch(() => {});
  const first = await ana.evaluate(() => window.__cards[0]);
  log('card:', JSON.stringify(first));
  check('alone, your own words make a card', !!first);
  check('marked as yours', first?.eye === 'You mentioned');
  await ana.click('.ctx-card [data-x]').catch(() => {});
  await person('Bruno', new URL('./silence.wav', import.meta.url).pathname, false);
  const joined = Date.now();
  log('Bruno joined');
  await ana.waitForTimeout(40000); // past the 20 s pause, two more loops of Ana's clip
  const after = await ana.evaluate((t) => window.__cards.filter((c) => c.t > t + 1500), joined);
  check('with someone else in the call, your own words make no card', after.length === 0, JSON.stringify(after));
} catch (e) {
  fails++;
  log('ERROR', e.message);
} finally {
  for (const b of browsers) await b.close().catch(() => {});
  log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
}
