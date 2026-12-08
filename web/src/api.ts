export interface JoinResult { token: string; identity: string; room: string }
export interface RoomInfo { room: string; exists?: boolean; space: { name: string } | null; people: string[] }
export interface Space { slug: string; name: string; people: string[] }
export interface ChatMsg { id: string; t: number; pid: string; name: string; text: string }
/** A transcript line; a translated one also keeps the spoken words it translates (orig). */
/** A context card: a glossary entry (src glossary) or a Wikidata item (src wikidata, with id). */
export interface CtxCard { key: string; said: string; kind: 'glossary' | 'name' | 'acronym' | 'term'; src: 'glossary' | 'wikidata' | 'ai'; title: string; desc: string; text?: string; more?: string; lang: string; id?: string }
export interface CtxLine { who: string; text: string }
export interface CtxTerm { text: string; key: string; kind: string }
export interface CtxMore { text: string; url: string; lang: string }
export interface GlossaryEntry { term: string; aliases: string[]; text: string; lang: string; text_en: string; kind: string; updated: number }
export interface Glossary { entries: GlossaryEntry[]; about: string }
export interface Line { t: number; pid: string; name: string; text: string; orig?: string }

const BASE = import.meta.env.BASE_URL; // "/realizemeeting/"

/** The session ran out (or the password changed): back to the password screen. */
function relogin(): never {
  const code = location.pathname.slice(BASE.length).replace(/\/+$/, '');
  location.assign(`${BASE}login?e=expired${/^[a-z0-9-]{3,60}$/.test(code) ? `&next=${code}` : ''}`);
  throw new Error('login_required');
}

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { ...init, credentials: 'same-origin', headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (res.status === 401 && !token) relogin();
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `http_${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  join: (room: string, name: string) => call<JoinResult>('api/join', { method: 'POST', body: JSON.stringify({ room, name }) }),
  room: (room: string) => call<RoomInfo>(`api/room?room=${encodeURIComponent(room)}`),
  spaces: () => call<{ spaces: Space[] }>('api/spaces'),
  createSpace: (name: string) => call<Space>('api/spaces', { method: 'POST', body: JSON.stringify({ name }) }),
  startCaptions: (token: string) => call<{ ok: boolean }>('api/captions', { method: 'POST' }, token),
  chat: (token: string) => call<{ messages: ChatMsg[] }>('api/chat', {}, token),
  sendChat: (token: string, text: string) => call<ChatMsg>('api/chat', { method: 'POST', body: JSON.stringify({ text }) }, token),
  contextTerms: (token: string, b: { text: string; lang: string; names: string[] }) =>
    call<{ terms: CtxTerm[] }>('api/context/terms', { method: 'POST', body: JSON.stringify(b) }, token),
  contextScan: (token: string, b: { lines: CtxLine[]; earlier: CtxLine[]; lang: string; to: string; names: string[]; seen: string[] }) =>
    call<{ card: CtxCard | null; busy?: boolean; asked?: boolean }>('api/context/scan', { method: 'POST', body: JSON.stringify(b) }, token),
  contextCard: (token: string, b: { text: string; kind?: string; lang: string; to: string; around?: string; word?: boolean; line?: string; earlier?: CtxLine[] }) =>
    call<{ card: CtxCard | null; busy?: boolean }>('api/context/card', { method: 'POST', body: JSON.stringify(b) }, token),
  contextMore: (token: string, id: string, to: string) =>
    call<{ more: CtxMore | null; busy?: boolean }>('api/context/more', { method: 'POST', body: JSON.stringify({ id, to }) }, token),
  glossary: () => call<Glossary>('api/glossary'),
  saveTerm: (e: Partial<GlossaryEntry> & { was?: string }) => call<Glossary>('api/glossary', { method: 'POST', body: JSON.stringify(e) }),
  deleteTerm: (term: string) => call<Glossary>('api/glossary/delete', { method: 'POST', body: JSON.stringify({ term }) }),
  saveAbout: (about: string) => call<Glossary>('api/glossary/about', { method: 'POST', body: JSON.stringify({ about }) }),
  transcript: (token: string, since = 0) => call<{ lines: Line[] }>(`api/transcript?format=json&since=${since}`, {}, token),
  async transcriptFile(token: string): Promise<Blob> {
    const res = await fetch(`${BASE}api/transcript?format=txt`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error('download_failed');
    return res.blob();
  },
};

export const lkUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${BASE}lk`;
