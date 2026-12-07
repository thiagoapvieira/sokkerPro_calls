// Context cards, without a browser: which words of a caption line get a card, and what the card says.
// Uses a throwaway data folder (its own glossary), and the real Wikidata (free). Run: node test/context-unit.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createContext } from '../server/context.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctx-'));
// Wikidata's answers for two words with many meanings, as they were on 5 Dec 2026, put in the cache so
// these checks ask nothing (Wikimedia allows an anonymous client about 10 requests a minute).
const r = (id, label, description, match = label) => ({ id, label, description, match: { text: match } });
fs.writeFileSync(path.join(dir, 'context-cache.json'), JSON.stringify({
  'w|sigma|pt': { at: Date.now(), v: [r('Q356368', 'Sigma', 'municipality of the Philippines in the province of Capiz'), r('Q7512321', 'Sigma Guitars', 'American musical instrument brand', 'Sigma'),
    r('Q25367868', 'Sigma', 'genus of algae'), r('Q3960340', 'Sigma', 'Italian review'), r('Q82858', 'Sigmaringen', 'city in Germany')] },
  'w|sbc|pt': { at: Date.now(), v: [r('Q1351880', 'Southern Baptist Convention', 'Christian denomination', 'SBC'), r('Q4958717', 'Brazilian Computer Society', 'academic publisher', 'SBC'),
    r('Q2326971', 'Stadtbus Crailsheim', 'transport company in Germany', 'SBC'), r('Q944780', 'single-board computer', 'complete computer built on a single circuit board', 'SBC')] },
}));
const ctx = createContext({ dataDir: dir, freqDir: new URL('../server/context/freq', import.meta.url).pathname });
ctx.glossary.upsert({ term: 'odd asiática', aliases: 'handicap asiático', text: 'Aposta com handicap que elimina o empate.', lang: 'pt', text_en: 'A handicap bet that removes the draw.', kind: 'Betting term' });
ctx.glossary.upsert({ term: 'SokkerPRO', text: 'App de resultados ao vivo da RealizeGreen, com estatísticas e alertas.', lang: 'pt', text_en: "RealizeGreen's live score app, with live stats and alerts.", kind: 'RealizeGreen product' });

let fails = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? `  ${extra}` : ''}`); if (!ok) fails++; };
const keys = (text, lang, names) => ctx.extract(text, lang, names).map((c) => `${c.kind}:${c.text}`);

// which words
const pt = keys('A gente fechou com a Betano mês passado, o GGR subiu 30% e agora queremos integrar via API com odds asiáticas.', 'pt');
console.log('  pt ->', pt.join(' | '));
check('glossary term found (plural)', pt.includes('glossary:odd asiática'));
check('rare name found', pt.includes('name:Betano'));
check('acronym found', pt.includes('acronym:GGR'));
check('everyday words left alone', !pt.some((k) => /mês|passado|subiu|integrar|gente|agora/i.test(k)));
check('at most 4 candidates', pt.length <= 4);

const en = keys('We signed with the Premier League last year and our subrogation partner in Malta handles KYC.', 'en');
console.log('  en ->', en.join(' | '));
check('multi-word name', en.includes('name:Premier League'));
check('rare lowercase term', en.includes('term:subrogation'));
check('common English words left alone', !en.some((k) => /signed|year|partner|handles/i.test(k)));

const common = keys('Google e Facebook usam o Brasil como mercado. Ok, vamos falar de feedback e deadline.', 'pt');
console.log('  common ->', common.join(' | ') || '(none)');
check('famous names and common English words get no card', common.length === 0);

const names = keys('O João falou com a Mariana sobre o SokkerPRO ontem.', 'pt', ['João Pedro', 'Mariana']);
console.log('  names ->', names.join(' | '));
check("people in the call get no card", !names.some((k) => /João|Mariana/.test(k)));
check('glossary product', names.includes('glossary:SokkerPRO'));

const start = keys('Banco do Brasil fechou parceria. O Flamengo ganhou.', 'pt');
console.log('  sentence starts ->', start.join(' | '));
check('name at the start of a sentence', start.includes('name:Banco do Brasil'));
check('"O Flamengo" is not a name', !start.some((k) => k.startsWith('name:O ')));

const events = keys('Eu acho que o evento da SBC Summit vai acontecer em Malta esse ano.', 'pt', ['Guilherme']);
console.log('  events ->', events.join(' | '));
check('an acronym before a name stays with it', events.includes('name:SBC Summit') && !events.includes('acronym:SBC'));
check('"Hi Bruno" is about Bruno, who is in the call', keys('Hi Bruno, thanks for joining.', 'en', ['Bruno']).length === 0);

// many meanings and nothing in the talk pointing at one: no card (from the cache above)
const sigma = await ctx.card({ text: 'Sigma', kind: 'name', lang: 'pt', to: 'pt', around: 'Eu acho que o Sigma vai acontecer no Brasil esse ano.' });
check('Sigma (a town, a guitar brand, an alga, a magazine) gets no card', sigma === null, JSON.stringify(sigma));
const sbc = await ctx.card({ text: 'SBC', kind: 'acronym', lang: 'pt', to: 'pt', around: 'A gente vai no SBC em Lisboa.' });
check('SBC is not the Southern Baptist Convention', sbc === null, JSON.stringify(sbc));

// what the cards say (real Wikidata; at most 8 lookups, Wikimedia's limit for an anonymous client)
const t0 = Date.now();
const gl = await ctx.card({ text: 'odds asiáticas', kind: 'glossary', lang: 'pt', to: 'pt' });
check('glossary card in the reader language', gl?.src === 'glossary' && gl.text.startsWith('Aposta'), gl?.text);
const glEn = await ctx.card({ text: 'odd asiática', kind: 'glossary', lang: 'pt', to: 'en' });
check('glossary card in English for an English reader', glEn?.text.startsWith('A handicap'), glEn?.text);
const betano = await ctx.card({ text: 'Betano', kind: 'name', lang: 'pt', to: 'pt', around: 'fechamos com a casa de apostas' });
console.log(`  Betano (${Date.now() - t0} ms):`, betano && `${betano.title} — ${betano.desc} [${betano.lang}] ${betano.id}`);
check('Betano is the betting company, not the village', !!betano && /apost|betting|gambl/i.test(betano.desc));
const kyc = await ctx.card({ text: 'KYC', kind: 'acronym', lang: 'en', to: 'en' });
console.log('  KYC:', kyc && `${kyc.title} — ${kyc.desc}`);
check('KYC explained', !!kyc && /customer/i.test(`${kyc.title} ${kyc.desc}`));
const malta = await ctx.card({ text: 'Malta', kind: 'name', lang: 'en', to: 'pt' });
console.log('  Malta:', malta && `${malta.title} — ${malta.desc} [${malta.lang}]`);
check('English speech, Portuguese card', malta?.lang === 'pt');
const ggr = await ctx.card({ text: 'GGR', kind: 'acronym', lang: 'pt', to: 'pt' });
check('no card rather than a wrong one (GGR is not a gene or an airport here)', ggr === null, JSON.stringify(ggr));
const m = betano ? await ctx.more({ id: betano.id, to: 'pt' }) : null;
console.log('  More:', m && `[${m.lang}] ${m.text.slice(0, 100)} ${m.url}`);
check('"More" brings the article opening', !!m && !!m.url);
const t1 = Date.now();
const again = await ctx.card({ text: 'Betano', kind: 'name', lang: 'pt', to: 'pt' });
check('second time comes from the cache', !!again && Date.now() - t1 < 50, `${Date.now() - t1} ms`);

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
