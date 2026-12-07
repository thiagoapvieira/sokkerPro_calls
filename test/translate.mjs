// Translated captions, end to end: Alice and Bob talk in English. Alice turns captions on before joining, in the
// pre-join Captions dialog, with translation into Portuguese; Bob leaves translation off (the default) and turns
// captions on in the call; Carol (silent) starts off and turns on Spanish halfway. Translated lines show the spoken
// words on top (p.src) and the translation under them (p.tr).
// Signs in with a session made from the server's own secret, so no password is needed:
//   node translate.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { makeSession } from '../server/auth.js';

const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const B = 'http://localhost:7890/realizemeeting';
const ROOM = `trans-${Math.random().toString(36).slice(2, 6)}-test`;
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const session = makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 3600_000).value;
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`, ...a);
const browsers = [];

async function person(name, wav, lang, prejoinLang) {
  const b = await chromium.launch({ executablePath: EXE, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=/root/pro/calls/test/${wav}`, '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  browsers.push(b);
  const ctx = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'realize_session', value: session, domain: 'localhost', path: '/realizemeeting/', httpOnly: true }]);
  if (lang) await ctx.addInitScript((l) => { localStorage.setItem('realize.translate', '1'); localStorage.setItem('realize.captionLang', l); }, lang);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log(name, 'PAGE ERROR', e.message));
  await p.goto(`${B}/${ROOM}`);
  await p.waitForSelector('.preview video', { state: 'attached', timeout: 60_000 }).catch(async (e) => { log(name, 'stuck at', p.url(), (await p.innerText('body').catch(() => '')).slice(0, 300)); throw e; });
  await p.fill('.ready input[name=name]', name);
  if (prejoinLang) {
    await p.click('[data-cc]');
    await p.click('dialog.ccdlg .switch-row');
    await p.click('dialog.ccdlg .mode:has(input[value=translate])');
    await p.selectOption('dialog.ccdlg [data-lang]', prejoinLang);
    await p.waitForTimeout(400);
    await p.screenshot({ path: '/root/pro/calls/test/shots/prejoin-captions.png' });
    await p.click('dialog.ccdlg [data-done]');
    log(name, 'pre-join captions button:', await p.getAttribute('[data-cc]', 'aria-label'));
  }
  await p.click('[data-join]');
  await p.waitForSelector('.call .tile');
  return p;
}

const seen = { Alice: [], Bob: [], Carol: [] };
const first = {};
async function watch(name, page) {
  while (!done) {
    const caps = await page.$$eval('.captions .seg', (els) => els.map((e) => {
      const src = e.querySelector('p.src'); const tr = e.querySelector('p.tr');
      const top = src && !src.hidden && src.textContent.trim() ? `[${src.textContent.trim()}] ⇒ ` : '';
      return `${e.closest('.turn').querySelector('.who').textContent}: ${top}${tr.textContent}`;
    })).catch(() => []);
    for (const c of caps) {
      if (!first[name] && c.split(': ')[1]?.trim()) { first[name] = Date.now() - ccAt; }
      const who = c.split(': ')[0];
      const last = seen[name].findLast((x) => x.startsWith(`${who}: `));
      if (last && c.startsWith(last.slice(0, Math.min(last.length, 30)))) seen[name][seen[name].lastIndexOf(last)] = c; // same line growing
      else if (!seen[name].includes(c)) seen[name].push(c);
    }
    await page.waitForTimeout(300);
  }
}

let done = false;
const ccAt = Date.now();
const alice = await person('Alice', 'alice.wav', null, 'pt');
const bob = await person('Bob', 'bob.wav');
const carol = await person('Carol', 'silence.wav');
log('room', ROOM, 'all in; Alice came in with captions on; Bob and Carol turn them on');
log('Alice CC button pressed:', await alice.getAttribute('[data-act="cc"]', 'aria-pressed'));
for (const p of [bob, carol]) await p.click('[data-act="cc"]');
const watchers = [watch('Alice', alice), watch('Bob', bob), watch('Carol', carol)];
// a few frames of Alice's captions, to see the spoken words (grey) turn into Portuguese
(async () => { await alice.waitForTimeout(9000); for (let i = 0; i < 6; i++) { await alice.locator('.captions').screenshot({ path: `/root/pro/calls/test/shots/pending-${i}.png` }).catch(() => {}); await alice.waitForTimeout(600); } })();
await carol.waitForTimeout(28_000);
await carol.click('[data-act="more"]');
log('Carol menu row:', await carol.$eval('[data-m="translate"]', (b) => b.textContent));
await carol.click('[data-m="settings"]');
const before = await carol.$eval('dialog.settings [data-lang]', (s) => ({ disabled: s.disabled, value: s.value, n: s.options.length }));
await carol.screenshot({ path: '/root/pro/calls/test/shots/settings-translate-off.png' });
log('Carol turns on translation into Spanish in Settings; language select before:', JSON.stringify(before));
await carol.check('dialog.settings [data-tr]');
await carol.selectOption('dialog.settings [data-lang]', 'es');
await carol.screenshot({ path: '/root/pro/calls/test/shots/settings-translate-on.png' });
await carol.keyboard.press('Escape');
await carol.click('[data-act="more"]');
log('Carol menu row now:', await carol.$eval('[data-m="translate"]', (b) => b.textContent));
await carol.keyboard.press('Escape');
await carol.waitForTimeout(28_000);
await alice.screenshot({ path: '/root/pro/calls/test/shots/captions-pt.png' });
const order = await alice.$$eval('.captions .seg.pair', (els) => els.map((e) => {
  const src = e.querySelector('p.src').getBoundingClientRect(); const tr = e.querySelector('p.tr').getBoundingClientRect();
  return src.bottom <= tr.top + 1;
}));
log('Alice pairs on screen:', order.length, 'spoken words above the translation in all:', order.every(Boolean));
await alice.click('[data-panel="transcript"]');
await alice.waitForTimeout(500);
const pairs = await alice.$$eval('.line.pair', (els) => els.map((e) => [e.querySelector('p.src')?.textContent, e.querySelector('p:not(.src)')?.textContent]));
log('Alice transcript pairs:', pairs.length, JSON.stringify(pairs.slice(0, 2)));
await alice.screenshot({ path: '/root/pro/calls/test/shots/transcript-pt.png' });
await carol.click('[data-panel="transcript"]');
await carol.waitForTimeout(500);
await carol.screenshot({ path: '/root/pro/calls/test/shots/transcript-es.png' });
done = true;
await Promise.all(watchers);
log('first caption after CC on (ms):', JSON.stringify(first));
for (const [who, lines] of Object.entries(seen)) {
  console.log(`\n== ${who} saw:`);
  for (const l of lines) console.log('   ', l.slice(0, 160));
}
for (const p of [alice, bob, carol]) if (await p.getAttribute('[data-act="cc"]', 'aria-pressed').catch(() => null) === 'true') await p.click('[data-act="cc"]').catch(() => {});
await alice.waitForTimeout(3000);
for (const b of browsers) await b.close();
console.log('\nroom', ROOM);
