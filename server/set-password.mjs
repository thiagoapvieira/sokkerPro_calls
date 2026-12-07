// Sets the platform password: stores only its scrypt hash in ../.env (and a session secret
// the first time). Changing the password signs everyone out. Restart calls-server afterwards.
//
//   node server/set-password.mjs            (asks twice, without echo)
//   printf '%s\n' "$PW" | node server/set-password.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';

const ENV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');

function askHidden(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(prompt)) process.stdout.write(prompt); };
    rl.question(prompt, (v) => { rl.close(); process.stdout.write('\n'); resolve(v); });
  });
}

async function readPassword() {
  if (process.stdin.isTTY) {
    const a = await askHidden('New password: ');
    const b = await askHidden('Repeat it: ');
    if (a !== b) throw new Error("The two entries don't match.");
    return a;
  }
  let raw = '';
  for await (const c of process.stdin) raw += c;
  return raw.split(/\r?\n/)[0];
}

const pw = await readPassword();
if (pw.length < 10 || pw.length > 256) { console.error('Use 10 to 256 characters.'); process.exit(1); }

let env = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
const set = (key, value) => {
  const line = `${key}=${value}`;
  env = new RegExp(`^${key}=.*$`, 'm').test(env) ? env.replace(new RegExp(`^${key}=.*$`, 'm'), line) : `${env.replace(/\n?$/, '\n')}${line}\n`;
};
set('REALIZE_PASS_HASH', await hashPassword(pw));
if (!/^REALIZE_SESSION_SECRET=.{32,}$/m.test(env)) set('REALIZE_SESSION_SECRET', crypto.randomBytes(32).toString('base64url'));
fs.writeFileSync(ENV, env, { mode: 0o600 });
fs.chmodSync(ENV, 0o600);
console.log('Password saved (hash only). Now run: pm2 restart calls-server');
