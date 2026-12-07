// Context cards: when someone in the call says a name or term the listener may not know, a short card
// explains it, like the captions on a TV show. The server decides what deserves a card and what it says
// (the glossary first, then an AI model reading the conversation, or Wikidata when no AI is set up). Here we
// decide when to ask and when a card shows: one at a time, a quiet stretch after each, at most one look at
// the conversation every 20 s (the free AI has a daily cap), once per term per call, never for a term the
// person said they know, and never for something said more than 40 s ago.
import { api, type CtxCard } from './api';
import { icon } from './icons';
import { esc, h, store, toast } from './util';

const GAP_MS = 20_000; // quiet time after a card closes before the next one
const SCAN_EVERY_MS = 20_000; // at most one look at the conversation this often (when it cost an AI request)
const FRESH_MS = 40_000; // lines older than this aren't worth a card any more

/** How long a card stays: long enough to read it twice. */
const lifeMs = (c: CtxCard) => Math.max(10_000, Math.min(20_000, 8000 + 45 * (c.desc.length + (c.text || '').length)));
const firstUpper = (s: string, lang: string) => (s ? s.charAt(0).toLocaleUpperCase(lang || undefined) + s.slice(1) : s);
const SAFE_LINK = /^https:\/\/([a-z-]+\.)?(wikipedia|wikidata)\.org\//;
const SOURCE = { glossary: 'Glossary', ai: 'AI', wikidata: 'Wikidata' } as const;

/** The card itself. who: whoever said the word. preview: a still copy (the glossary page). */
export function cardEl(c: CtxCard, who: string, preview = false): HTMLElement {
  const desc = firstUpper(c.desc, c.lang);
  return h(`<article class="ctx-card${preview ? ' ctx-still' : ''}" lang="${esc(c.lang)}" aria-label="${esc(`About ${c.title}`)}">
    <p class="ctx-eye" lang="en">${who ? `${esc(who)} mentioned` : 'Mentioned'}</p>
    <h3 class="ctx-title">${esc(c.title)}</h3>
    ${desc ? `<p class="ctx-desc">${esc(desc)}</p>` : ''}
    ${c.text ? `<p class="ctx-text">${esc(c.text)}</p>` : ''}
    <div class="ctx-more" hidden><p></p><a target="_blank" rel="noopener noreferrer"></a></div>
    <div class="ctx-foot" lang="en">
      ${c.id || c.more ? `<button type="button" class="ctx-btn" data-more>${icon('chevron', 16)}More</button>` : ''}
      <button type="button" class="ctx-btn" data-known>I know this</button>
      <span class="ctx-src">${SOURCE[c.src] || ''}</span>
    </div>
    <button type="button" class="ctx-x" data-x aria-label="Close" lang="en">${icon('x', 16)}</button>
    <i class="ctx-life" aria-hidden="true"></i>
  </article>`);
}

interface Heard { text: string; lang: string; who: string; at: number }

export interface ContextCards {
  /** A finished line, as spoken (from someone else, or mine while I'm alone in the call). */
  heard(line: { text: string; lang: string; who: string }): void;
  /** A word someone clicked in the captions: show its card now. */
  lookup(word: string, lang: string, line: string, who: string): Promise<void>;
  /** Drop what's waiting and what's showing (context cards turned off). */
  clear(): void;
  stop(): void;
}

export function contextCards(o: { token: string; layer: HTMLElement; names: () => string[]; readLang: () => string }): ContextCards {
  const known = new Set(store.knownTerms);
  const shown: string[] = []; // terms already carded in this call
  let pending: Heard[] = []; // lines not looked at yet
  let earlier: Heard[] = []; // the last lines already looked at: context for the next look
  let current: { el: HTMLElement; card: CtxCard; done: () => void } | null = null;
  let quietUntil = 0;
  let lastScan = 0;
  let timer = 0;
  let scanning = false;
  let dead = false;
  // trimmed to fit the server's 10 kB request limit
  const plain = (l: Heard) => ({ who: l.who.slice(0, 60), text: l.text.slice(0, 500) });
  const seen = () => [...shown.slice(-30), ...[...known].slice(-30)].map((k) => k.slice(0, 60));

  // Look at the new lines once there's room for a card: none showing, the quiet stretch over, and the last
  // look that cost an AI request at least 20 s ago.
  function schedule() {
    clearTimeout(timer);
    if (dead || scanning || current) return;
    const now = Date.now();
    pending = pending.filter((l) => now - l.at < FRESH_MS);
    if (!pending.length) return;
    const wait = Math.max(quietUntil, lastScan + SCAN_EVERY_MS) - now;
    if (wait > 0) { timer = window.setTimeout(schedule, wait); return; }
    void scan();
  }

  async function scan() {
    const lines = pending.slice(-4);
    pending = [];
    scanning = true;
    let r: Awaited<ReturnType<typeof api.contextScan>> | null = null;
    try {
      r = await api.contextScan(o.token, { lines: lines.map(plain), earlier: earlier.map(plain), lang: lines[lines.length - 1].lang, to: o.readLang(), names: o.names(), seen: seen() });
    } catch { /* look again with the next lines */ }
    scanning = false;
    earlier = [...earlier, ...lines].slice(-3);
    if (dead) return;
    if (r?.asked) lastScan = Date.now(); // only a look that cost an AI request counts toward the pace
    if (r?.busy) lastScan = Date.now() + 40_000; // a limit was reached: wait a minute
    const c = r?.card;
    if (c && !known.has(c.key) && !shown.includes(c.key)) {
      shown.push(c.key);
      const said = c.said.toLowerCase();
      show(c, (lines.find((l) => l.text.toLowerCase().includes(said)) || lines[lines.length - 1]).who);
    }
    schedule();
  }

  function close(quiet: boolean) {
    if (!current) return;
    const { el, done } = current;
    current = null;
    done();
    el.classList.add('out');
    setTimeout(() => el.remove(), 240);
    if (quiet) quietUntil = Date.now() + GAP_MS;
    schedule();
  }

  function show(card: CtxCard, who: string) {
    if (current) { const old = current; current = null; old.done(); old.el.remove(); }
    const el = cardEl(card, who);
    el.style.setProperty('--life', `${lifeMs(card)}ms`);
    o.layer.append(el);
    // the card waits while the pointer or focus is on it, and for good once "More" is open
    const holds = new Set<string>();
    let left = lifeMs(card);
    let since = Date.now();
    let t = window.setTimeout(() => close(true), left);
    const sync = () => {
      el.classList.toggle('held', holds.size > 0);
      clearTimeout(t);
      if (holds.size) left -= Date.now() - since;
      else { since = Date.now(); t = window.setTimeout(() => close(true), Math.max(2500, left)); }
    };
    const hold = (k: string, on: boolean) => { if (holds.has(k) !== on) { if (on) holds.add(k); else holds.delete(k); sync(); } };
    el.addEventListener('pointerenter', () => hold('hover', true));
    el.addEventListener('pointerleave', () => hold('hover', false));
    el.addEventListener('focusin', () => hold('focus', true));
    el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget as Node)) hold('focus', false); });
    el.querySelector('[data-x]')!.addEventListener('click', () => close(true));
    el.querySelector('[data-known]')!.addEventListener('click', () => {
      known.add(card.key);
      store.knownTerms = [...known];
      close(true);
    });
    el.querySelector<HTMLButtonElement>('[data-more]')?.addEventListener('click', (e) => {
      hold('open', true);
      void more(el, card, e.currentTarget as HTMLButtonElement);
    });
    current = { el, card, done: () => clearTimeout(t) };
  }

  // "More": the AI wrote it with the card; a Wikidata card fetches the Wikipedia article's opening.
  async function more(el: HTMLElement, c: CtxCard, btn: HTMLButtonElement) {
    const box = el.querySelector<HTMLElement>('.ctx-more')!;
    const p = box.querySelector('p')!;
    const a = box.querySelector('a')!;
    if (c.more) {
      p.textContent = c.more;
      a.remove();
    } else {
      btn.disabled = true;
      btn.lastChild!.textContent = 'Loading…';
      let r: Awaited<ReturnType<typeof api.contextMore>> | null = null;
      try { r = await api.contextMore(o.token, c.id || '', o.readLang()); } catch { /* shown below */ }
      if (!r || r.busy || !r.more) {
        btn.disabled = false;
        btn.lastChild!.textContent = r?.busy ? 'Busy, try again' : 'More';
        return;
      }
      p.textContent = r.more.text;
      p.lang = r.more.lang;
      p.hidden = !r.more.text;
      if (SAFE_LINK.test(r.more.url)) {
        a.href = r.more.url;
        a.innerHTML = `${/wikipedia\.org/.test(r.more.url) ? 'Read on Wikipedia' : 'Open on Wikidata'}${icon('external', 14)}`;
      } else a.remove();
    }
    box.hidden = false;
    btn.remove();
    el.classList.add('open');
  }

  return {
    heard(l) {
      if (dead || !l.text.trim()) return;
      pending = [...pending, { ...l, at: Date.now() }].slice(-6);
      schedule();
    },
    async lookup(word, lang, line, who) {
      let r: Awaited<ReturnType<typeof api.contextCard>> | null = null;
      try { r = await api.contextCard(o.token, { text: word, word: true, line: line.slice(0, 800), lang, to: o.readLang(), around: earlier.map((l) => l.text).join(' ').slice(0, 600), earlier: earlier.map(plain) }); } catch { /* below */ }
      if (dead) return;
      if (!r || r.busy) { toast('Lookups are busy right now. Try again in a minute.'); return; }
      if (!r.card) { toast(`Nothing to explain about “${word}”.`); return; }
      if (!shown.includes(r.card.key)) shown.push(r.card.key);
      show(r.card, who);
    },
    clear() {
      pending = [];
      clearTimeout(timer);
      if (current) { current.done(); current.el.remove(); current = null; }
    },
    stop() {
      dead = true;
      this.clear();
    },
  };
}

/** The word under a click in some text, and the whole line it belongs to. */
export function wordAt(x: number, y: number): { word: string; node: Node } | null {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  let node: Node | null = null;
  let off = 0;
  if (doc.caretPositionFromPoint) { const p = doc.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
  else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const s = node.textContent || '';
  const isW = (ch: string) => /[\p{L}\p{N}'’&-]/u.test(ch);
  let a = off;
  let b = off;
  while (a > 0 && isW(s[a - 1])) a--;
  while (b < s.length && isW(s[b])) b++;
  const word = s.slice(a, b).replace(/^['’&-]+|['’&-]+$/g, '');
  return word.length >= 2 && /\p{L}/u.test(word) ? { word, node } : null;
}
