// Settings with the caption language, on a phone: does it fit and scroll?
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { makeSession } from '../server/auth.js';
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const b = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--lang=pt-BR'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR', permissions: ['camera', 'microphone'] });
await ctx.addCookies([{ name: 'realize_session', value: makeSession(env.REALIZE_SESSION_SECRET, env.REALIZE_PASS_HASH, 600_000).value, domain: 'localhost', path: '/realizemeeting/', httpOnly: true }]);
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.goto(`http://localhost:7890/realizemeeting/phone-lang-${Math.random().toString(36).slice(2, 6)}`);
await p.waitForSelector('.preview video', { state: 'attached' });
await p.fill('.ready input[name=name]', 'Paula');
await p.tap('[data-join]');
await p.waitForSelector('.call .tile');
console.log('default caption language for a pt-BR phone:', await p.evaluate(() => navigator.languages.join(',')), '->',
  await p.evaluate(() => localStorage.getItem('realize.captionLang')));
await p.tap('[data-act="more"]');
await p.waitForTimeout(300);
await p.screenshot({ path: 'shots/phone-menu-lang.png' });
await p.tap('[data-m="lang"]');
await p.waitForTimeout(400);
await p.screenshot({ path: 'shots/phone-settings-lang.png' });
const box = await p.$eval('dialog.settings', (d) => ({ h: d.getBoundingClientRect().height, scroll: d.scrollHeight, client: d.clientHeight, sel: d.querySelector('[data-lang]').selectedOptions[0].textContent }));
console.log('dialog', JSON.stringify(box));
await b.close();
