// server/context-ai.js without the network: a fake OpenRouter answers, and we check what the module asks
// and what it turns into a card (no invented terms, limits respected).   node context-ai-unit.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAiContext } from '../server/context-ai.js';

let fails = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? `  ${extra}` : ''}`); if (!ok) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctx-ai-'));

// the fake: answers with the next queued reply and records the request
let replies = [];
const asked = [];
globalThis.fetch = async (url, init) => {
  asked.push({ url, headers: init.headers, body: JSON.parse(init.body) });
  const r = replies.shift() ?? { status: 200, content: '{"term": ""}' };
  return { ok: r.status === 200, status: r.status, json: async () => ({ choices: [{ message: { content: r.content } }] }), text: async () => r.why || '' };
};
const say = (content) => replies.push({ status: 200, content: typeof content === 'string' ? content : JSON.stringify(content) });
const L = (who, text) => ({ who, text });

check('no key: no AI', createAiContext({ dataDir: dir, key: '' }) === null);

process.env.CONTEXT_AI_DAILY = '5';
const ai = createAiContext({ dataDir: dir, key: 'sk-test', model: 'test/model:free' });
const base = { to: 'pt', names: ['Bruno', 'Ana'], earlier: [L('Ana', 'Bom dia')] };

say({ term: 'SBC Summit', title: 'SBC Summit', desc: 'Conferência de apostas esportivas e iGaming.', more: 'Acontece em Lisboa.' });
const c = await ai.scan({ ...base, lines: [L('Bruno', 'Vou estar no SBC Summit semana que vem.')], seen: ['kyc'], about: 'dados de apostas', glossary: ['SokkerPRO'] });
check('a term that was said makes a card', c?.title === 'SBC Summit' && c.src === 'ai' && c.key === 'sbc summit' && c.lang === 'pt', JSON.stringify(c));
check('desc loses its full stop, more is kept', c?.desc === 'Conferência de apostas esportivas e iGaming' && c.more === 'Acontece em Lisboa.');
const req = asked.at(-1);
check('asks the chosen model, JSON out', req.body.model === 'test/model:free' && req.body.response_format?.type === 'json_object');
check('sends nothing about who we are (no referer or title headers)', Object.keys(req.headers).sort().join() === 'authorization,content-type');
const user = req.body.messages[1].content;
check('the prompt has the new lines, earlier lines, people, seen terms, company and glossary',
  /NEW lines:\nBruno: Vou estar no SBC Summit/.test(user) && /Earlier in the conversation:\nAna: Bom dia/.test(user) && /People in the call: Bruno, Ana/.test(user)
  && /Already explained: kyc/.test(user) && /dados de apostas/.test(user) && /SokkerPRO/.test(user) && /Reader's language: Portuguese/.test(user));

say({ term: 'Bet365', title: 'Bet365', desc: 'Casa de apostas', more: '' });
check('a term nobody said makes no card', (await ai.scan({ ...base, lines: [L('Bruno', 'A Betano fechou com a gente.')] })) === null);
say({ term: '' });
check('"nothing here" makes no card', (await ai.scan({ ...base, lines: [L('Bruno', 'Tudo bem com você?')] })) === null);
say('I think the term is KYC');
check('an answer that is not JSON makes no card', (await ai.scan({ ...base, lines: [L('Bruno', 'Falta o KYC.')] })) === null);

say({ term: 'KYC', title: 'Know Your Customer', desc: 'Verificação de identidade do cliente', more: 'Exigido por reguladores.' });
const e = await ai.explain({ word: 'KYC', line: 'Falta o KYC do cliente.', earlier: [], to: 'pt' });
check('a clicked word is explained as used in its line', e?.title === 'Know Your Customer' && /clicked "KYC" in this line:\nFalta o KYC do cliente\./.test(asked.at(-1).body.messages[1].content));

await new Promise((r) => setTimeout(r, 2200)); // saved to disk 2 s after the last card
const again = createAiContext({ dataDir: dir, key: 'sk-test' });
check('a card already written comes back without asking (and survives a restart)', again.remembered('sbc summit', 'pt')?.title === 'SBC Summit' && again.remembered('kyc', 'pt')?.title === 'Know Your Customer');
check('but only in the language it was written in', again.remembered('sbc summit', 'en') === null);
const before = asked.length;
check('the daily cap stops asking (5 used)', (await ai.scan({ ...base, lines: [L('Bruno', 'Mais uma.')] })) === undefined && asked.length === before);
check('the count is kept on disk', JSON.parse(fs.readFileSync(path.join(dir, 'context-ai-usage.json'), 'utf8')).n === 5);

process.env.CONTEXT_AI_DAILY = '100';
const ai2 = createAiContext({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'ctx-ai-')), key: 'sk-test' });
replies.push({ status: 429, content: '' });
check('OpenRouter busy (429): busy', (await ai2.scan({ ...base, lines: [L('Bruno', 'Uma.')] })) === undefined);
const n429 = asked.length;
check('and no more asking for a while', (await ai2.scan({ ...base, lines: [L('Bruno', 'Duas.')] })) === undefined && asked.length === n429);
check('thinking is turned off and the fallback model is offered', asked[0].body.reasoning?.enabled === false && asked[0].body.models?.length === 2);

const ai3 = createAiContext({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'ctx-ai-')), key: 'sk-test' });
const realNow = Date.now;
replies.push({ status: 429, content: '', why: '{"error":{"message":"Rate limit exceeded: free-models-per-day"}}' });
await ai3.scan({ ...base, lines: [L('Bruno', 'Três.')] });
Date.now = () => realNow() + 5 * 60_000; // five minutes later
const nDay = asked.length;
check('the free daily limit: no more asking until tomorrow', (await ai3.scan({ ...base, lines: [L('Bruno', 'Quatro.')] })) === undefined && asked.length === nDay);
Date.now = realNow;

// a one-word name is checked again with no conversation
const ai4 = createAiContext({ dataDir: dir, key: 'sk-test' });
say({ term: 'Beighton', title: 'Beighton', desc: 'Empresa de tecnologia para apostas', more: '' });
say({ right: false, is: 'a place name' });
check('a one-word name the check rejects makes no card', (await ai4.scan({ ...base, lines: [L('Bruno', 'Fechamos com a Beighton.')] })) === null);
const chk = asked.at(-1).body.messages;
check('the check carries no conversation, only the name and the claim', chk[1].content === 'Name: Beighton\nClaim: Beighton: Empresa de tecnologia para apostas' && /You check facts/.test(chk[0].content));
check('and a rejected card is not kept', ai4.remembered('beighton', 'pt') === null);
say({ term: 'Betano', title: 'Betano', desc: 'Casa de apostas esportivas online', more: '' });
say({ right: true, is: 'an online sportsbook' });
check('a one-word name the check confirms makes a card', (await ai4.scan({ ...base, lines: [L('Bruno', 'Fechamos com a Betano.')] }))?.title === 'Betano' && ai4.remembered('betano', 'pt')?.title === 'Betano');
const nAcr = asked.length;
say({ term: 'GGR', title: 'GGR', desc: 'Receita bruta de jogos', more: '' });
check('an acronym needs no check (one request)', (await ai4.scan({ ...base, lines: [L('Bruno', 'O GGR caiu.')] }))?.title === 'GGR' && asked.length === nAcr + 1);

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
