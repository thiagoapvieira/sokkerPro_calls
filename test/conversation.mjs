// The captions conversation: Ana thinks out loud (a long turn with pauses), Bob replies, Ana answers.
// Carol watches as spoken (desktop), Dan reads in Portuguese (wide desktop), Eve reads in Portuguese on a phone.
// Screenshots go to shots/conversation/; checks that reading back (scroll up) shows "Latest" and that it returns.
//   node conversation.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { makeSession } from '../server/auth.js';
const OUT = new URL('./shots/conversation', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const session = makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 3600_000).value;
const ROOM = `feed-${Math.random().toString(36).slice(2, 6)}-test`;
const browsers = [];
async function person(name, wav, { w = 1280, hh = 800, cc = false, tr = '', mobile = false } = {}) {
  const b = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  browsers.push(b);
  const ctx = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: w, height: hh }, isMobile: mobile, hasTouch: mobile });
  await ctx.addCookies([{ name: 'realize_session', value: session, domain: 'localhost', path: '/realizemeeting/', httpOnly: true }]);
  await ctx.addInitScript(([c, t]) => { localStorage.setItem('realize.captions', c ? '1' : '0'); localStorage.setItem('realize.translate', t ? '1' : '0'); if (t) localStorage.setItem('realize.captionLang', t); }, [cc, tr]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(name, 'PAGE ERROR', e.message));
  await p.goto(`http://localhost:7890/realizemeeting/${ROOM}`);
  await p.waitForSelector('.preview video', { state: 'attached' });
  await p.fill('.ready input[name=name]', name);
  await p.click('[data-join]');
  await p.waitForSelector('.call .tile');
  return p;
}
const SIL = '/root/pro/calls/test/silence.wav';
const carol = await person('Carol', SIL, { cc: true });
const dan = await person('Dan', SIL, { cc: true, tr: 'pt', w: 1920, hh: 1080 });
const eve = await person('Eve', SIL, { cc: true, tr: 'pt', w: 390, hh: 844, mobile: true });
const t0 = Date.now();
await person('Ana', new URL('./conv-ana.wav', import.meta.url).pathname);
await person('Bob', new URL('./conv-bob.wav', import.meta.url).pathname);
const at = async (s) => { const wait = s * 1000 - (Date.now() - t0); if (wait > 0) await carol.waitForTimeout(wait); };
const snap = async (tag) => {
  for (const [n, p] of [['carol', carol], ['dan', dan], ['eve', eve]]) await p.screenshot({ path: `${OUT}/${tag}-${n}.png` });
  const info = await carol.evaluate(() => { const f = document.querySelector('[data-feed]'); return { turns: f.children.length, h: f.clientHeight, sh: f.scrollHeight, top: f.scrollTop, band: getComputedStyle(document.querySelector('.stage')).paddingBottom }; });
  console.log(tag, 'carol feed', JSON.stringify(info));
};
await at(24); await snap('a-mid');
await at(37); await snap('b-after-ana');
await at(50); await snap('c-after-bob');
await at(66); await snap('d-end');
// read back: Carol shrinks the captions with the divider (Home = smallest), then scrolls the conversation up
await carol.focus('[data-sizer]'); await carol.keyboard.press('Home'); await carol.waitForTimeout(900);
console.log('carol after shrinking:', await carol.evaluate(() => { const f = document.querySelector('[data-feed]'); const c = document.querySelector('.captions').getBoundingClientRect(); return JSON.stringify({ boxW: Math.round(c.width), boxH: Math.round(c.height), overflow: f.scrollHeight > f.clientHeight }); }));
await carol.mouse.move(640, 690);
await carol.mouse.wheel(0, -400); await carol.waitForTimeout(500);
console.log('after scrolling up: Latest button shown =', await carol.isVisible('[data-jump]'), await carol.evaluate(() => { const f = document.querySelector('[data-feed]'); const e = document.elementFromPoint(640, 690); return JSON.stringify({ top: f.scrollTop, sh: f.scrollHeight, ch: f.clientHeight, at: e && (e.className || e.tagName) }); }));
await carol.screenshot({ path: `${OUT}/e-scrolled-carol.png` });
await carol.click('[data-jump]'); await carol.waitForTimeout(400);
console.log('after Latest: at end =', await carol.evaluate(() => { const f = document.querySelector('[data-feed]'); return f.scrollTop + f.clientHeight >= f.scrollHeight - 8; }), 'button hidden =', !(await carol.isVisible('[data-jump]')));
const text = await dan.$$eval('[data-feed] .turn', (ts) => ts.map((t) => `${t.querySelector('.who').textContent}: ${[...t.querySelectorAll('.seg')].map((s) => (s.querySelector('p.src:not([hidden])') ? `[${s.querySelector('p.src').textContent}] ` : '') + s.querySelector('p.tr').textContent).join(' | ')}`));
console.log('Dan reads:'); for (const l of text) console.log('  ', l.slice(0, 400));
for (const p of [carol, dan, eve]) await p.click('[data-act="cc"]').catch(() => {});
await carol.waitForTimeout(1000);
for (const b of browsers) await b.close();
