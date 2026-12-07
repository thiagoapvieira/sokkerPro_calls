// Measures what Soniox bills: two people talking, one silent, captions on for ~45 s, then off.
// Read the result in the agent log: "soniox stream for ... closed after" and the room summary line.
import { chromium } from 'playwright-core';
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const B = 'http://localhost:7890/realizemeeting';
const ROOM = `cost-${Math.random().toString(36).slice(2, 6)}-test`;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const browsers = [];
async function person(name, wav) {
  const b = await chromium.launch({ executablePath: EXE, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=/root/pro/calls/test/${wav}`, '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  browsers.push(b);
  const p = await (await b.newContext({ permissions: ['camera', 'microphone'] })).newPage();
  await p.goto(`${B}/${ROOM}`);
  await p.fill('input[name=password]', process.env.REALIZE_PW);
  await Promise.all([p.waitForNavigation(), p.click('button[type=submit]')]);
  await p.waitForSelector('.preview video', { state: 'attached' });
  await p.fill('.ready input[name=name]', name);
  await p.click('[data-join]');
  await p.waitForSelector('.call .tile');
  return p;
}
const alice = await person('Alice', 'alice.wav');
await person('Bob', 'bob.wav');
await person('Carol (silent)', 'silence.wav');
log('room', ROOM, '- 3 people in; captions ON');
await alice.click('[data-act="cc"]');
await alice.waitForTimeout(45_000);
log('captions OFF');
await alice.click('[data-act="cc"]');
await alice.waitForTimeout(15_000);
log('everyone leaves');
for (const b of browsers) await b.close();
