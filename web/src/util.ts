export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

/** Speaker colours. Each passes 4.5:1 as text on white and carries white initials. No greens: green means "on" here. */
// light enough to read as name text on the dark app greys (5.5:1 or more on #2b2d31); avatars put dark initials on them
export const PALETTE = ['#6cb4ff', '#ff7aa8', '#c49bff', '#ff9e64', '#949cf7', '#e0b07a', '#7cc4d4'];

/**
 * Colours handed out per call, in join order, so two people in the call never share one
 * (up to the palette size). A colour stays with its person for the whole call.
 */
export function speakerColors() {
  const given = new Map<string, string>();
  return (id: string, present: string[] = []): string => {
    let c = given.get(id);
    if (c) return c;
    const used = new Set(given.values());
    const inCall = new Set(present.map((x) => given.get(x)).filter(Boolean));
    c = PALETTE.find((x) => !used.has(x)) ?? PALETTE.find((x) => !inCall.has(x)) ?? PALETTE[given.size % PALETTE.length];
    given.set(id, c);
    return c;
  };
}

/** Space covers: deep fields that carry white type. No greens: green means "on" here. */
export const COVERS = ['#1f4e8c', '#7a1f3d', '#5b2a86', '#8a3b12', '#0e4f63', '#2f3f8f', '#6b5410', '#7b2a6b'];
/** A space keeps the same cover colour everywhere (home, pre-join), picked from its slug. */
export function coverHue(key: string): string {
  let x = 7;
  for (const c of key) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return COVERS[x % COVERS.length];
}
/** The big letter on a cover: the first letter or digit of the name. */
export function coverLetter(name: string): string {
  return (name.trim().match(/[\p{L}\p{N}]/u)?.[0] || '#').toUpperCase();
}

/** The space picked on the home page, so its room page can show the same cover before the server answers. */
let lastCover: { slug: string; name: string } | null = null;
export const setLastCover = (slug: string, name: string) => { lastCover = { slug, name }; };
export const lastCoverFor = (slug: string) => (lastCover?.slug === slug ? lastCover.name : '');

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function clock(t = Date.now()): string {
  return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** The app's path prefix, e.g. "/realizemeeting/" (always ends with a slash). */
export const BASE = import.meta.env.BASE_URL;
/** A link to a room, to copy and share. */
export const roomLink = (code: string) => `${location.origin}${BASE}${code}`;

export function newMeetingCode(): string {
  const a = 'abcdefghijkmnopqrstuvwxyz';
  const pick = (n: number) => Array.from({ length: n }, () => a[Math.floor(Math.random() * a.length)]).join('');
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}

/** Accepts a bare code, a code with spaces, or a full link to a room. */
export function parseRoomInput(raw: string): string | null {
  let v = raw.trim().toLowerCase();
  // a full link: the room code is its last path segment (…/realizemeeting/abc-defg-hij)
  try { if (/^https?:\/\//.test(v)) v = new URL(v).pathname.split('/').filter(Boolean).pop() || ''; } catch { /* keep v */ }
  v = v.replace(/\s+/g, '-');
  return /^[a-z0-9]{3,12}(-[a-z0-9]{3,12}){0,3}$/.test(v) ? v : null;
}

export function toast(text: string, ms = 4000): void {
  const box = document.getElementById('toasts')!;
  const el = h(`<div class="toast">${esc(text)}</div>`);
  box.append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 250); }, ms);
}

export const store = {
  get name(): string { return localStorage.getItem('realize.name') || ''; },
  set name(v: string) { localStorage.setItem('realize.name', v); },
  /** Turn captions on when joining (picked on the pre-join screen). Off unless they turn it on. */
  get captionsOn(): boolean { return localStorage.getItem('realize.captions') === '1'; },
  set captionsOn(v: boolean) { localStorage.setItem('realize.captions', v ? '1' : '0'); },
  /** How much of the call screen the captions get, as a share of its height, after the person dragged the
   *  divider (null = the default split). */
  // (a new key on 05/12/2026, when the default became a small video: splits saved before that start fresh)
  get capShare(): number | null { const v = Number(localStorage.getItem('realize.capSplit')); return v > 0 && v < 1 ? v : null; },
  set capShare(v: number | null) { if (v == null) localStorage.removeItem('realize.capSplit'); else localStorage.setItem('realize.capSplit', v.toFixed(3)); },
  get excludeVoice(): boolean { return localStorage.getItem('realize.noTranscribe') === '1'; },
  set excludeVoice(v: boolean) { localStorage.setItem('realize.noTranscribe', v ? '1' : '0'); },
  /** Whether this person reads captions translated. Off until they turn it on. */
  get translate(): boolean { return localStorage.getItem('realize.translate') === '1'; },
  set translate(v: boolean) { localStorage.setItem('realize.translate', v ? '1' : '0'); },
  /** Language to translate captions into: their pick, else their computer's language, else English. */
  get captionLang(): string {
    const v = localStorage.getItem('realize.captionLang') || '';
    return CAPTION_LANGS.includes(v) ? v : defaultCaptionLang() || 'en';
  },
  set captionLang(v: string) { localStorage.setItem('realize.captionLang', v); },
  /** Context cards: short explanations of names and terms the others say. Off unless they turn it on. */
  get contextOn(): boolean { return localStorage.getItem('realize.context') === '1'; },
  set contextOn(v: boolean) { localStorage.setItem('realize.context', v ? '1' : '0'); },
  /** Terms this person said they already know ("I know this"): no card for them again. */
  get knownTerms(): string[] { try { const v = JSON.parse(localStorage.getItem('realize.ctxKnown') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } },
  set knownTerms(v: string[]) { localStorage.setItem('realize.ctxKnown', JSON.stringify(v.slice(-400))); },
};

// Languages the captions can be translated into (Soniox's list).
export const CAPTION_LANGS = ('af sq ar az eu be bn bs bg ca zh hr cs da nl en et fi fr gl de el gu he hi hu id it ja kn kk ko lv lt '
  + 'mk ms ml mr no fa pl pt pa ro ru sr sk sl es sw sv tl ta te th tr uk ur vi cy').split(' ');
const ALIASES: Record<string, string> = { nb: 'no', nn: 'no', fil: 'tl', iw: 'he', in: 'id' };

export function defaultCaptionLang(): string {
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const base = String(tag || '').toLowerCase().split(/[-_]/)[0];
    const code = ALIASES[base] || base;
    if (CAPTION_LANGS.includes(code)) return code;
  }
  return '';
}

const enNames = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; } })();
/** English name of a caption language ('Portuguese'). */
export function langName(code: string): string {
  return enNames?.of(code) || code;
}
/** The name people know their language by ('português'), when it differs from the English one. */
export function langNative(code: string): string {
  try {
    const n = new Intl.DisplayNames([code], { type: 'language' }).of(code) || '';
    return n && n.toLowerCase() !== langName(code).toLowerCase() ? n : '';
  } catch { return ''; }
}
