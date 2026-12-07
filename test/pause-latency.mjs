// After a long pause, does the next sentence reopen Soniox on a ready connection? One person talks
// 7 s, is silent 25 s, and so on (pause.wav); captions on for 75 s. Read the agent log afterwards.
// Signs in with a session made from the server's own secret, so no password is needed:
//   node translate.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { makeSession } from '../server/auth.js';

const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const B = 'http://localhost:7890/realizemeeting';
const ROOM = `pause-${Math.random().toString(36).slice(2, 6)}-test`;
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const session = makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 3600_000).value;
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`, ...a);
const browsers = [];

async function person(name, wav, lang) {
  const b = await chromium.launch({ executablePath: EXE, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=/root/pro/calls/test/${wav}`, '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  browsers.push(b);
  const ctx = await b.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'realize_session', value: session, domain: 'localhost', path: '/realizemeeting/', httpOnly: true }]);
  if (lang !== undefined) await ctx.addInitScript((l) => localStorage.setItem('realize.captionLang', l), lang);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log(name, 'PAGE ERROR', e.message));
  await p.goto(`${B}/${ROOM}`);
  await p.waitForSelector('.preview video', { state: 'attached', timeout: 60_000 }).catch(async (e) => { log(name, 'stuck at', p.url(), (await p.innerText('body').catch(() => '')).slice(0, 300)); throw e; });
  await p.fill('.ready input[name=name]', name);
  await p.click('[data-join]');
  await p.waitForSelector('.call .tile');
  return p;
}

const dana = await person('Dana', 'pause.wav', '');
log('room', ROOM, 'captions on');
await dana.click('[data-act="cc"]');
await dana.waitForTimeout(75_000);
await dana.click('[data-act="cc"]');
await dana.waitForTimeout(3000);
for (const b of browsers) await b.close();
log('done');
