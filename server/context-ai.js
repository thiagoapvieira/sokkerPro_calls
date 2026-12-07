// Context cards written by an AI model on OpenRouter (a free model by default): it reads the last lines of
// the conversation, picks the one term a business partner may not know, and explains it in the reader's
// language, in the sense the conversation gives it ("SBC Summit": the iGaming conference, not a church).
// It answers nothing when it isn't sure: no card beats a wrong one.
//
// Settings (.env): OPENROUTER_API_KEY (required for this to run), CONTEXT_AI_MODEL (default below),
// CONTEXT_AI_FALLBACKS (comma-separated models OpenRouter tries when the first is busy), CONTEXT_AI_DAILY (requests a day, default 45: OpenRouter allows 50 a day on free models to an account that
// never bought US$10 of credits, 1000 to one that did), CONTEXT_AI_RPM (default 18; the free limit is 20).
import fs from 'node:fs';
import path from 'node:path';

const URL_ = 'https://openrouter.ai/api/v1/chat/completions';
// Measured 05/12 on real call lines: Nemotron Lightning answers in about 1 s with thinking off; Gemma's free
// pool at Google is shared by everyone on OpenRouter and is often full, so it is only the fallback.
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning:free';
const DEFAULT_FALLBACKS = 'google/gemma-4-31b-it:free';
const TIMEOUT_MS = 15_000;

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const LANG_NAMES = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; } })();
const langName = (c) => LANG_NAMES?.of(c) || c;

const SYSTEM = `You add short explanation cards to a live business video call, like the captions on a TV show that explain a company or a term. The reader is a business person. Rules:
- Pick at most ONE term from the NEW lines that this reader may not know: a company, brand, product, event, organization, acronym, industry jargon or technical term.
- Never pick: everyday words; names of the people in the call; very famous things everyone knows (Google, Brazil, the World Cup); terms already explained (listed); a word you can't explain with confidence.
- Use the conversation to get the meaning it has HERE (in a sports betting talk, "SBC Summit" is the iGaming conference in Lisbon, not a church).
- The lines come from speech recognition, which mishears names. A name you don't recognize as a real company, brand, event or term is NOT worth a card: never guess what it is from how it sounds or from the rest of the conversation. A wrong card is much worse than no card.
- If you are not sure what it means here, or nothing is worth a card, answer {"term": ""}.
- "term" must be copied exactly as it appears in the new lines.
- Write "title", "desc" and "more" in the reader's language. "title": the proper name of the thing, spelled right: the lines come from speech recognition and may misspell names ("Mastercad" is Mastercard), but "term" stays as written in the lines. "desc": what it is, at most 12 words, no full stop. "more": 2 short, plain sentences of lasting facts about the thing itself (what it is for, who uses it), not about the conversation or other things in it. Never dates, years, numbers or rankings: they go out of date. No guessing, no marketing.
Examples (reader's language English):
NEW: "We already integrated with Betfair." -> {"term": "Betfair", "title": "Betfair", "desc": "Online betting exchange and sportsbook", "more": "..."}
NEW: "I spoke with the people at Kravenly about this." -> {"term": ""} (a name you don't know: no guessing)
NEW: "Let's talk again next week." -> {"term": ""}
Answer with JSON only: {"term": "...", "title": "...", "desc": "...", "more": "..."}`;

// Small models make up what an unknown name is from the conversation around it ("Beighton", misheard, became
// "a betting technology company" in a betting talk). So a one-word name gets a second, short question with no
// conversation at all: is this claim right? Measured 05/12: rejects misheard and made-up names, keeps SiGMA.
const CHECK = `You check facts. You get a name and a claim about what it is. Answer from your own knowledge only.
Answer {"right": true} only if you know a real company, brand, product, event, organization, place or term by this exact name (or an obvious misspelling of one) and the claim fits it.
If you don't know the name, or you know it as something else, answer {"right": false}. JSON only: {"right": true|false, "is": "what you know it as, a few words, or empty"}`;
// a single word with a capital letter that isn't an all-caps acronym (KYC, GGR): a name, the risky kind
const oneWordName = (t) => !/\s/.test(t) && /\p{Lu}/u.test(t) && !/^[\p{Lu}\d&]{2,6}$/u.test(t);

export function createAiContext({ dataDir, key = process.env.OPENROUTER_API_KEY, model = process.env.CONTEXT_AI_MODEL || DEFAULT_MODEL,
  fallbacks = (process.env.CONTEXT_AI_FALLBACKS ?? DEFAULT_FALLBACKS).split(',').map((m) => m.trim()).filter((m) => m && m !== model) }) {
  if (!key) return null;
  const DAILY = Number(process.env.CONTEXT_AI_DAILY) || 45;
  const RPM = Number(process.env.CONTEXT_AI_RPM) || 18;
  const USAGE = path.join(dataDir, 'context-ai-usage.json');
  let usage = { day: '', n: 0 };
  try { usage = JSON.parse(fs.readFileSync(USAGE, 'utf8')); } catch { /* new */ }
  let recent = []; // request times in the last minute
  let blockedUntil = 0; // OpenRouter said 429: wait
  let inFlight = 0;
  // cards already written, by term and reader language: a term that comes up again (KYC in every call) costs
  // no request. Kept for 180 days, at most 3000.
  const CARDS = path.join(dataDir, 'context-ai-cards.json');
  let cards = {};
  try { cards = JSON.parse(fs.readFileSync(CARDS, 'utf8')); } catch { /* new */ }
  let saveTimer = null;
  function keep(c) {
    if (!c) return c;
    cards[`${c.key}|${c.lang}`] = { card: c, at: Date.now() };
    const all = Object.entries(cards);
    if (all.length > 3000) cards = Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, 3000));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { fs.writeFileSync(CARDS + '.tmp', JSON.stringify(cards)); fs.renameSync(CARDS + '.tmp', CARDS); } catch { /* memory still has it */ } }, 2000);
    return c;
  }

  const today = () => new Date().toISOString().slice(0, 10);
  function take() {
    const now = Date.now();
    if (now < blockedUntil || inFlight >= 3) return false;
    recent = recent.filter((t) => now - t < 60_000);
    if (recent.length >= RPM) return false;
    if (usage.day !== today()) usage = { day: today(), n: 0 };
    if (usage.n >= DAILY) return false;
    recent.push(now);
    usage.n++;
    try { fs.writeFileSync(USAGE, JSON.stringify(usage)); } catch { /* counting only */ }
    return true;
  }

  /** The model's JSON answer, or undefined when it couldn't be asked (limits, network, timeout). */
  async function ask(user, system = SYSTEM, maxTokens = 400) {
    if (!take()) return undefined;
    inFlight++;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(URL_, {
        method: 'POST',
        signal: ctl.signal,
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          ...(fallbacks.length ? { models: [model, ...fallbacks] } : {}),
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          temperature: 0.1,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          reasoning: { enabled: false }, // thinking models would spend the whole answer thinking
        }),
      });
      if (r.status === 429) {
        // the free daily limit: nothing until it resets (midnight UTC); a busy model: a short wait
        const why = await r.text().catch(() => '');
        const tomorrow = new Date(); tomorrow.setUTCHours(24, 0, 0, 0);
        blockedUntil = /per-day/i.test(why) ? tomorrow.getTime() : Date.now() + 30_000;
        if (/per-day/i.test(why)) console.error('context-ai: free daily limit reached, AI cards resume at 00:00 UTC');
        return undefined;
      }
      if (!r.ok) { console.error('context-ai', r.status, (await r.text().catch(() => '')).slice(0, 200)); return undefined; }
      const j = await r.json();
      const text = String(j?.choices?.[0]?.message?.content || '');
      if (!text) console.error('context-ai: empty answer', j?.model, j?.choices?.[0]?.finish_reason);
      const m = /\{[\s\S]*\}/.exec(text);
      if (!m) return null;
      try { return JSON.parse(m[0]); } catch { return null; }
    } catch (e) {
      if (e.name !== 'AbortError') console.error('context-ai', e.message);
      return undefined;
    } finally {
      clearTimeout(timer);
      inFlight--;
    }
  }

  // The card from the model's answer, only if the term really is in what was said (no invented terms).
  function toCard(a, said, to) {
    if (!a || typeof a !== 'object') return null;
    const term = clean(a.term, 80);
    if (term.length < 2 || !norm(said).includes(norm(term))) return null;
    const title = clean(a.title, 80) || term;
    const desc = clean(a.desc, 160).replace(/\.$/, '');
    const more = clean(a.more, 500);
    if (!desc) return null;
    return { key: norm(term), said: term, kind: 'term', src: 'ai', title, desc, more, lang: to };
  }

  // The card, once a one-word name passed the check without the conversation (undefined: busy).
  async function checked(c) {
    if (!c || !oneWordName(c.said)) return keep(c);
    const v = await ask(`Name: ${c.said}\nClaim: ${c.title}: ${c.desc}`, CHECK, 80);
    if (v === undefined) return undefined;
    return v?.right === true ? keep(c) : null;
  }

  const people = (names) => (names.length ? names.map((n) => clean(n, 60)).join(', ') : '(none given)');
  const context = (about, glossary) => [
    about ? `About the reader's company: ${clean(about, 400)}` : '',
    glossary.length ? `The company's own terms (already have cards): ${glossary.slice(0, 40).join(', ')}` : '',
  ].filter(Boolean).join('\n');

  return {
    model,
    /** A card the AI already wrote for this term in this language, if any. */
    remembered(key, to) {
      const e = cards[`${key}|${to}`];
      return e && Date.now() - e.at < 180 * 86_400_000 ? e.card : null;
    },
    /** A card for the most useful term in the new lines, null when there is none, undefined when busy. */
    async scan({ earlier = [], lines, to, names = [], seen = [], about = '', glossary = [] }) {
      const fmt = (l) => `${clean(l.who, 60) || 'Someone'}: ${clean(l.text, 600)}`;
      const said = lines.map((l) => l.text).join(' ');
      const user = [
        context(about, glossary),
        `Reader's language: ${langName(to)}`,
        `People in the call: ${people(names)}`,
        seen.length ? `Already explained: ${seen.slice(-40).join(', ')}` : '',
        earlier.length ? `Earlier in the conversation:\n${earlier.map(fmt).join('\n')}` : '',
        `NEW lines:\n${lines.map(fmt).join('\n')}`,
        `Write "title", "desc" and "more" in ${langName(to)}.`,
      ].filter(Boolean).join('\n\n');
      const a = await ask(user);
      return a === undefined ? undefined : checked(toCard(a, said, to));
    },
    /** A word the reader clicked in the captions: explain it as used in its line. */
    async explain({ word, line, earlier = [], to, about = '', glossary = [] }) {
      const user = [
        context(about, glossary),
        `Reader's language: ${langName(to)}`,
        earlier.length ? `Earlier in the conversation:\n${earlier.map((l) => `${clean(l.who, 60)}: ${clean(l.text, 600)}`).join('\n')}` : '',
        `The reader clicked "${clean(word, 80)}" in this line:\n${clean(line, 800)}`,
        `Explain the term the clicked word belongs to (e.g. "Summit" in "SBC Summit" means "SBC Summit"); "term" is that term as written in the line. The reader asked, so explain it even if it is well known; an everyday word too if it has a special meaning here. Only if it is an ordinary word with no special meaning, answer {"term": ""}.`,
        `Write "title", "desc" and "more" in ${langName(to)}.`,
      ].filter(Boolean).join('\n\n');
      const a = await ask(user);
      return a === undefined ? undefined : checked(toCard(a, line, to));
    },
  };
}
