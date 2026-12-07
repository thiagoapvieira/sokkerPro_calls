// Context cards ("Context" in the call): when someone else says a name, an acronym or a rare term, a
// short card explains it, like the captions on a TV show. Only a few words ever get a card:
//   - terms from the company glossary (data/glossary.json), first;
//   - acronyms (GGR, KYC) and proper names (Betano, Premier League), unless they are everyday words;
//   - rare words: outside the 25,000 commonest words of the language spoken and the 10,000 commonest
//     in English (lists from wordfreq, in context/freq/).
// A card is only made when there is a trustworthy explanation: the glossary entry, or a Wikidata item whose
// meaning fits a business conversation (a company, a league, a technology; never a village, a gene or a
// person), named and described in the reader's language. "More" adds the opening of the Wikipedia article.
// Everything here is free: no paid API. The browser picks what to show and when (once per meeting, one
// card every 30 s, never a word the viewer said) and asks for one card at a time, to spare Wikimedia.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'realize-meetings/1.0 (self-hosted meeting app; context cards)';
const DAY = 24 * 3600_000;
const CACHE_TTL = 7 * DAY;
const MISS_TTL = 1 * DAY;
const CACHE_MAX = 5000;
const FETCH_MS = 2500;
const RARE_RANK = 25_000; // a lowercase word past this rank in its language is rare...
const RARE_EN_RANK = 10_000; // ...unless it is a common English word (deadline, feedback)
const NAME_RANK = 5_000; // a name or acronym this common (Google, Brasil, OK) needs no card
const WIKI_LANGS = new Set(('af sq ar az eu be bn bs bg ca zh hr cs da nl en et fi fr gl de el gu he hi hu id it ja kn kk ko lv lt '
  + 'mk ms ml mr no fa pl pt pa ro ru sr sk sl es sw sv tl ta te th tr uk ur vi cy').split(' '));
// small words that may sit inside a name: Banco do Brasil, Bank of America, Casa de Papel
const CONNECTORS = new Set(['de', 'da', 'do', 'das', 'dos', 'del', 'la', 'le', 'of', 'the', 'von', 'van', 'der', 'di', 'du', 'des']);

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const langOf = (v) => { const s = String(v || '').toLowerCase().slice(0, 8); return WIKI_LANGS.has(s) ? s : ''; };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first sentence or two of a summary, at most ~260 characters, cut at a sentence end. */
function shortText(extract) {
  const t = clean(extract, 1200);
  if (t.length <= 260) return t;
  const parts = t.match(/[^.!?。]+[.!?。]+(\s|$)/g) || [t];
  let out = '';
  for (const p of parts) { if ((out + p).length > 260) break; out += p; }
  return (out || t.slice(0, 257).replace(/\s+\S*$/, '') + '…').trim();
}

export function createContext({ dataDir, freqDir }) {
  const GLOSSARY = path.join(dataDir, 'glossary.json');
  const CACHE_FILE = path.join(dataDir, 'context-cache.json');
  const PROFILE = path.join(dataDir, 'context-profile.json');

  // ---- word frequency (rank of each word in its language, 1 = commonest) ----
  const ranks = new Map(); // lang -> Map(word -> rank) | null when there is no list
  function rankMap(lang) {
    if (!ranks.has(lang)) {
      let m = null;
      try {
        m = new Map();
        fs.readFileSync(path.join(freqDir, `${lang}.txt`), 'utf8').split('\n').forEach((w, i) => { if (w && !m.has(w)) m.set(w, i + 1); });
      } catch { m = null; }
      ranks.set(lang, m);
    }
    return ranks.get(lang);
  }
  const rankIn = (lang, w) => rankMap(lang)?.get(w.toLowerCase()) ?? Infinity;
  const common = (w, lang, limit) => rankIn(lang, w) <= limit || rankIn('en', w) <= limit;

  // ---- glossary ----
  let glossary = [];
  try { glossary = JSON.parse(fs.readFileSync(GLOSSARY, 'utf8')); } catch { glossary = []; }
  if (!Array.isArray(glossary)) glossary = [];
  let glossaryRe = null; // one regex over every term and alias, longest first
  function buildGlossaryRe() {
    const keys = [];
    for (const e of glossary) for (const k of [e.term, ...(e.aliases || [])]) { const n = norm(k); if (n) keys.push(n); }
    keys.sort((a, b) => b.length - a.length);
    // whole words only; a plural ending is fine (odd asiatica / odds asiaticas)
    glossaryRe = keys.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${keys.map((k) => k.split(' ').map((w) => `${escRe(w)}(?:e?s)?`).join(' ')).join('|')})(?![\\p{L}\\p{N}])`, 'gu') : null;
  }
  buildGlossaryRe();
  function glossaryEntry(text) {
    const n = norm(text);
    const strip = (s) => s.split(' ').map((w) => w.replace(/e?s$/, '')).join(' ');
    return glossary.find((e) => [e.term, ...(e.aliases || [])].some((k) => norm(k) === n || strip(norm(k)) === strip(n))) || null;
  }
  function saveGlossary() {
    fs.writeFileSync(GLOSSARY + '.tmp', JSON.stringify(glossary, null, 2));
    fs.renameSync(GLOSSARY + '.tmp', GLOSSARY);
    buildGlossaryRe();
  }
  const glossaryApi = {
    list: () => glossary.slice().sort((a, b) => a.term.localeCompare(b.term)),
    upsert(body) {
      const term = clean(body.term, 60);
      const text = clean(body.text, 400);
      if (term.length < 2 || text.length < 3) throw Object.assign(new Error('invalid_entry'), { code: 400 });
      const aliases = (Array.isArray(body.aliases) ? body.aliases : String(body.aliases || '').split(','))
        .map((a) => clean(a, 60)).filter((a) => a.length >= 2 && norm(a) !== norm(term)).slice(0, 8);
      const entry = { term, aliases, text, lang: langOf(body.lang) || 'en', text_en: clean(body.text_en, 400), kind: clean(body.kind, 40), updated: Date.now() };
      const i = glossary.findIndex((e) => norm(e.term) === norm(body.was || term));
      if (i >= 0) glossary[i] = entry;
      else {
        if (glossary.length >= 500) throw Object.assign(new Error('glossary_full'), { code: 429 });
        glossary.push(entry);
      }
      saveGlossary();
      return entry;
    },
    remove(term) {
      const before = glossary.length;
      glossary = glossary.filter((e) => norm(e.term) !== norm(clean(term, 60)));
      if (glossary.length !== before) saveGlossary();
      return before !== glossary.length;
    },
  };

  // ---- picking the words ----
  /** Candidates in one caption line, best first: [{ text, key, kind }] */
  function extract(text, lang, names = []) {
    const line = clean(text, 2000);
    const nameWords = new Set(names.flatMap((n) => norm(clean(n, 60)).split(' ')).filter(Boolean));
    const out = new Map(); // key -> candidate
    const add = (c) => { if (!out.has(c.key) || out.get(c.key).score < c.score) out.set(c.key, c); };

    // (norm keeps the length of an ordinary line, so positions in it match positions in the line)
    const taken = []; // [from, to) of the glossary terms found: words inside them are the term's
    if (glossaryRe) {
      const n = norm(line);
      for (const m of n.matchAll(glossaryRe)) {
        const e = glossaryEntry(m[1]);
        if (e) { add({ text: e.term, key: norm(e.term), kind: 'glossary', score: 100, at: m.index }); taken.push([m.index, m.index + m[0].length]); }
      }
    }
    const inGlossary = (at) => taken.some(([a, b]) => at >= a && at < b);

    const toks = [];
    for (const m of line.matchAll(/[\p{L}\p{N}]+(?:['’\-.&][\p{L}\p{N}]+)*/gu)) toks.push({ w: m[0], at: m.index, end: m.index + m[0].length });
    const gap = (i) => line.slice(toks[i - 1].end, toks[i].at);
    const startsSentence = (i) => i === 0 || /[.!?…:;"“«(]/.test(gap(i));
    const isUpper = (w) => /^\p{Lu}/u.test(w);
    const isAcronym = (w) => /^[\p{Lu}\d&]{2,6}$/u.test(w) && (w.match(/\p{Lu}/gu) || []).length >= 2;
    const isName = (w) => isUpper(w) && !isAcronym(w);
    const allNames = (words) => words.every((w) => nameWords.has(norm(w)));

    for (let i = 0; i < toks.length; i++) {
      const w = toks[i].w;
      if (/^\d/.test(w) || inGlossary(toks[i].at)) continue;
      // an acronym right before a name starts that name: "SBC Summit", "ICE London" (not "SBC", the church)
      const runsOn = i + 1 < toks.length && /^\s+$/.test(gap(i + 1)) && isName(toks[i + 1].w);
      if (isAcronym(w) && !runsOn) {
        if (!common(w, lang, NAME_RANK) && !allNames([w])) add({ text: w, key: norm(w), kind: 'acronym', score: 60, at: toks[i].at });
        continue;
      }
      if (isName(w) || isAcronym(w)) {
        // A capital at the start of a sentence proves nothing: it counts as a name when the word is rare,
        // or when a name runs on from it ("Banco do Brasil fechou", not "O Flamengo").
        const nameAt = (k) => k < toks.length && /^\s+$/.test(gap(k)) && isName(toks[k].w);
        const nextIsName = nameAt(i + 1) || (i + 1 < toks.length && CONNECTORS.has(toks[i + 1].w.toLowerCase()) && /^\s+$/.test(gap(i + 1)) && nameAt(i + 2));
        if (startsSentence(i) && rankIn(lang, w) <= RARE_RANK && !(nextIsName && rankIn(lang, w) > 200)) continue;
        // a name may run over a few words: Premier League, Banco do Brasil
        const words = [w];
        let j = i + 1;
        while (j < toks.length && words.length < 5 && /^\s+$/.test(gap(j))) {
          const nx = toks[j].w;
          if (isName(nx) || isAcronym(nx)) { words.push(nx); j++; continue; } // Banco BMG
          if (CONNECTORS.has(nx.toLowerCase()) && j + 1 < toks.length && /^\s+$/.test(gap(j + 1)) && isName(toks[j + 1].w)) { words.push(nx, toks[j + 1].w); j += 2; continue; }
          break;
        }
        const phrase = words.join(' ');
        const content = words.filter((x) => !CONNECTORS.has(x.toLowerCase()));
        // (a name with someone in the call in it is about them: "Hi Bruno" when Bruno is here)
        if (!content.some((x) => nameWords.has(norm(x))) && (content.length > 1 || !common(w, lang, NAME_RANK))) {
          add({ text: phrase, key: norm(phrase), kind: 'name', score: content.length > 1 ? 58 : 50, at: toks[i].at });
        }
        i = j - 1;
        continue;
      }
      // An ordinary lowercase word: only when it is rare (and the language has a list to judge by).
      // A hyphenated one (e-commerce) is rare only if one of its parts is.
      const rare = (x) => rankIn(lang, x) > RARE_RANK && rankIn('en', x) > RARE_EN_RANK;
      if (w.length >= 5 && /^\p{Ll}[\p{L}'’-]*$/u.test(w) && rankMap(lang) && rare(w)
        && (!w.includes('-') || w.split('-').some((x) => x.length >= 3 && rare(x)))) {
        add({ text: w, key: norm(w), kind: 'term', score: 30, at: toks[i].at });
      }
    }
    return [...out.values()]
      .sort((a, b) => b.score - a.score || a.at - b.at)
      .slice(0, 4)
      .map(({ text, key, kind }) => ({ text, key, kind }));
  }

  // ---- explaining them (Wikidata: free, no key) ----
  // Wikimedia allows 10 requests a minute to a client that gives no contact in its User-Agent, 200 with one
  // (mediawiki.org/wiki/Wikimedia_APIs/Rate_limits). CONTEXT_UA_CONTACT (a URL or an e-mail) lifts the cap.
  const CONTACT = clean(process.env.CONTEXT_UA_CONTACT, 120);
  const UA_HEADER = CONTACT ? `${UA.replace(/\)$/, `; ${CONTACT})`)}` : UA;
  const PER_MIN = Number(process.env.CONTEXT_WIKI_RPM) || (CONTACT ? 150 : 8);
  const sent = []; // times of the requests made in the last minute
  let blockedUntil = 0; // after a 429: wait what Wikimedia asked
  const budget = () => {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60_000) sent.shift();
    return now >= blockedUntil && sent.length < PER_MIN;
  };

  let cache = new Map(); // key -> { at, v }
  try { cache = new Map(Object.entries(JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')))); } catch { cache = new Map(); }
  let saveTimer = null;
  function cacheSet(key, v) {
    cache.delete(key);
    cache.set(key, { at: Date.now(), v });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    if (!saveTimer) saveTimer = setTimeout(() => {
      saveTimer = null;
      try { fs.writeFileSync(CACHE_FILE + '.tmp', JSON.stringify(Object.fromEntries(cache))); fs.renameSync(CACHE_FILE + '.tmp', CACHE_FILE); } catch { /* the cache is only a speed-up */ }
    }, 5000);
  }
  function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > (hit.v ? CACHE_TTL : MISS_TTL)) { cache.delete(key); return undefined; }
    return hit.v;
  }

  let inFlight = 0;
  /** JSON from Wikimedia, or undefined when it couldn't be asked (over the budget, busy, network). */
  async function getJson(url) {
    if (inFlight >= 3 || !budget()) return undefined; // Wikimedia asks for 3 concurrent requests at most
    inFlight++;
    sent.push(Date.now());
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA_HEADER, accept: 'application/json' }, signal: AbortSignal.timeout(FETCH_MS), redirect: 'follow' });
      if (res.status === 429 || res.status === 503) {
        const wait = Number(res.headers.get('retry-after'));
        blockedUntil = Date.now() + (wait > 0 ? Math.min(wait, 600) * 1000 : 60_000);
        console.warn(`context: wikimedia said ${res.status}, pausing lookups ${Math.round((blockedUntil - Date.now()) / 1000)} s`);
        return undefined;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch { return undefined; } finally { inFlight--; }
  }

  // Which meaning of a word: Wikidata lists them, most notable first. A meaning about a village, a gene, a
  // person, a film... is not what a business meeting means, so those never make a card; a company, a
  // league, a technology, a country... count in favour, and so do words the company described itself with
  // (data/context-profile.json) or that came up in the conversation just before.
  const GOOD = /\b(company|business|brand|platform|software|app|application|service|startup|organi[sz]ation|bank|league|club|team|competition|tournament|championship|cup|technology|protocol|standard|programming|currency|cryptocurrency|exchange|market|regulator|regulatory|agency|association|federation|website|online|game|sport|sports|betting|gambling|casino|bookmaker|football|soccer|basketball|tennis|payment|financial|finance|investment|fund|law|legal|concept|method|process|product|country|city|capital|state|metric|indicator|revenue|marketing|advertising|media|network|customer|client|compliance|regulation|verification|identity|licen[cs]e|tax|accounting|banking|insurance|contract|trade|commerce|commercial|industry|conference|exhibition|summit|expo|trade fair|corporation|conglomerate|multinational|firm|enterprise|retailer|manufacturer|airline|operator|subsidiary|stock|credit|loan|equity|asset|economic|economics|management|strategy|framework|computing|internet|digital|database|data)\b/g;
  const BAD = /\b(village|suco|hamlet|commune|municipality|township|unincorporated|census|parish|neighbou?rhood|locality|airport|station|river|stream|mountain|hill|lake|island of|street|road|church|gene|genome|protein|cell line|enzyme|chemical|compound|species|genus|family of|taxon|asteroid|galaxy|star|family name|given name|surname|male given|female given|disambiguation|wikimedia|scholarly|article|album|song|single|episode|film|novel|book|painting|ship|horse|band|footballer|player|politician|actor|actress|singer|musician|writer|journalist|businessman|businesswoman|entrepreneur|lawyer|painter|athlete|coach|scientist|economist|engineer|physician|priest|artist|producer|presenter|rapper|composer|poet|historian|professor|human|person|born|botanist|biologist|zoologist|entomologist|mycologist|chemist|physicist|mathematician|astronomer|philosopher|theologian|architect|photographer|screenwriter|filmmaker|playwright|novelist|comedian|dancer|sculptor|illustrator|cartoonist|youtuber|influencer|cyclist|swimmer|boxer|wrestler|diplomat|bishop|soldier|chef|hymn)\b/;
  // (everyday English words prove nothing: "based", "with", "company")
  const stems = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && rankIn('en', w) > 3000).map((w) => w.slice(0, 5)));
  const NOISE = /\b(family name|given name|surname|male given|female given|disambiguation|wikimedia|scholarly article)\b/;
  let profile = { about: '' };
  try { profile = { about: '', ...JSON.parse(fs.readFileSync(PROFILE, 'utf8')) }; } catch { /* none yet */ }

  function pickMeaning(results, query, around) {
    const q = norm(query);
    const acronym = /^[\p{Lu}\d&]{2,6}$/u.test(query.trim());
    const own = stems(query);
    const hints = new Set([...stems(`${profile.about} ${glossary.map((e) => `${e.kind} ${e.text}`).join(' ')} ${around}`)].filter((x) => !own.has(x)));
    const exact = []; // every meaning this exact word has (family names and the like left out): how ambiguous it is
    const fit = []; // the ones that could be meant in a business conversation
    results.forEach((r, i) => {
      const byLabel = norm(r.label || '') === q;
      if (!byLabel && norm(r.match?.text || '') !== q) return; // Betanodavirus is not Betano
      const d = String(r.description || '').toLowerCase();
      if (!d || NOISE.test(d)) return;
      exact.push(r.id);
      if (BAD.test(d)) return;
      const good = (d.match(GOOD) || []).length;
      // Matched through another of its names only (an alias, a surname): trusted only for a company, product,
      // place or the like. "Bayton" is not Ross Patrick Bayton, the botanist.
      if (!byLabel && !acronym && !good) return;
      let overlap = 0;
      for (const x of stems(d)) if (hints.has(x)) overlap++;
      fit.push({ id: r.id, label: r.label, desc: r.description, i, good, overlap });
    });
    if (!fit.length) return null;
    // The conversation, the glossary or "About your company" backs a meaning: that one.
    const backed = fit.filter((v) => v.overlap > 0).sort((a, b) => b.overlap - a.overlap || a.i - b.i)[0];
    if (backed) return backed;
    // Otherwise only a businesslike meaning (a company, a league, a country, a concept), and only when nothing
    // else could be meant: it is the word's first meaning, or the word has at most two. "SBC" is a church, a bus
    // company, a computer and four more; "Sigma" a town, a guitar brand, an alga and a magazine: no card, since
    // a wrong card is worse than none.
    const top = fit[0];
    if (top.good && (exact[0] === top.id || exact.length <= 2)) return top;
    return null;
  }

  /** The Wikidata item a word means here, with its name and one-line description in the reader's language. */
  async function fromWikidata(term, lang, to, around) {
    // the meanings Wikidata lists are kept; which one fits is decided each time (the conversation counts)
    const key = `w|${norm(term)}|${lang}`;
    let list = cacheGet(key);
    if (list === undefined) {
      const j = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=7&language=${lang}&uselang=en&search=${encodeURIComponent(term)}`);
      if (j === undefined) return undefined;
      list = (j?.search || []).map((r) => ({ id: r.id, label: r.label, description: r.description, match: { text: r.match?.text } }));
      cacheSet(key, list.length ? list : null);
    }
    const found = list ? pickMeaning(list, term, around) : null;
    if (!found) return null;
    if (to === 'en') return { id: found.id, title: found.label, desc: found.desc, lang: 'en' };
    const lk = `d|${found.id}|${to}`;
    let local = cacheGet(lk);
    if (local === undefined) {
      const j = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|descriptions&languages=${to}&ids=${found.id}`);
      const e = j?.entities?.[found.id];
      local = e ? { title: e.labels?.[to]?.value || '', desc: e.descriptions?.[to]?.value || '' } : null;
      if (j !== undefined) cacheSet(lk, local);
    }
    return { id: found.id, title: local?.title || found.label, desc: local?.desc || found.desc, lang: local?.desc ? to : 'en' };
  }

  /** "More": the opening of the Wikipedia article, in the reader's language when there is one. */
  async function more({ id, to }) {
    const qid = /^Q\d{1,12}$/.test(String(id)) ? String(id) : '';
    const t = langOf(to) || 'en';
    if (!qid) return null;
    const key = `m|${qid}|${t}`;
    const hit = cacheGet(key);
    if (hit !== undefined) return hit;
    const j = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&sitefilter=${t}wiki|enwiki&ids=${qid}`);
    if (j === undefined) return undefined;
    const links = j?.entities?.[qid]?.sitelinks || {};
    const wiki = links[`${t}wiki`] ? t : links.enwiki ? 'en' : '';
    let v = null;
    if (wiki) {
      const title = links[`${wiki}wiki`].title;
      const s = await getJson(`https://${wiki}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
      if (s === undefined) return undefined;
      if (s && typeof s.extract === 'string') v = { text: shortText(s.extract), url: String(s.content_urls?.desktop?.page || ''), lang: wiki };
    }
    if (!v) v = { text: '', url: `https://www.wikidata.org/wiki/${qid}`, lang: 'en' };
    cacheSet(key, v);
    return v;
  }

  // The entry in the reader's language when it has it: its own text, else the English one, else its own.
  function fromGlossary(e, to) {
    const own = e.lang === to || !e.text_en;
    return { title: e.term, desc: e.kind || '', text: own ? e.text : e.text_en, lang: own ? e.lang : 'en', src: 'glossary' };
  }

  /** A card for one candidate, or null when nothing explains it (undefined: couldn't ask right now). */
  async function card({ text, kind, lang, to, around }) {
    const said = clean(text, 80);
    if (said.length < 2) return null;
    const l = langOf(lang) || 'en';
    const t = langOf(to) || l;
    const e = glossaryEntry(said);
    if (e) return { key: norm(e.term), said, kind: 'glossary', ...fromGlossary(e, t) };
    if (kind === 'glossary') return null;
    const v = await fromWikidata(said, l, t, clean(around, 600));
    if (!v) return v;
    return { key: norm(said), said, kind: ['name', 'acronym', 'term'].includes(kind) ? kind : 'term', src: 'wikidata', ...v };
  }

  /** A word someone clicked in the captions: no rarity rules, they asked. When the line has a name or term
   *  that holds the word ("Banco" in "Banco do Brasil"), that is what they meant; else the word itself. */
  async function cardForWord({ q, line, lang, to, around }) {
    const word = clean(q, 80).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (word.length < 2) return null;
    const w = norm(word);
    const hit = line ? extract(line, lang).find((c) => c.text.includes(' ') && norm(c.text).split(' ').includes(w)) : null;
    if (hit) {
      const v = await card({ text: hit.text, kind: hit.kind, lang, to, around });
      if (v !== null) return v;
    }
    return card({ text: word, kind: /^[\p{Lu}\d]{2,6}$/u.test(word) ? 'acronym' : /^\p{Lu}/u.test(word) ? 'name' : 'term', lang, to, around });
  }

  const profileApi = {
    get: () => profile.about,
    set(about) {
      profile = { about: clean(about, 400) };
      fs.writeFileSync(PROFILE + '.tmp', JSON.stringify(profile, null, 2));
      fs.renameSync(PROFILE + '.tmp', PROFILE);
      return profile.about;
    },
  };

  /** The glossary's card for a term, or null (no lookups). */
  function glossaryCard(text, to) {
    const said = clean(text, 80);
    const e = said.length >= 2 ? glossaryEntry(said) : null;
    return e ? { key: norm(e.term), said, kind: 'glossary', ...fromGlossary(e, langOf(to) || e.lang) } : null;
  }

  return { extract, card, cardForWord, glossaryCard, more, glossary: glossaryApi, profile: profileApi };
}
