import {
  ConnectionState, DisconnectReason, LocalParticipant, Participant, ParticipantKind, Room, RoomEvent, Track,
  VideoPresets, type LocalTrackPublication, type TrackPublication,
} from 'livekit-client';
import { api, lkUrl, type ChatMsg, type Line } from './api';
import { contextCards, wordAt } from './ctxcard';
import { icon } from './icons';
import { go } from './main';
import type { Media } from './prejoin';
import { flagImg } from './flags';
import { BASE, CAPTION_LANGS, clock, esc, h, initials, langName, langNative, roomLink, speakerColors, store, toast } from './util';

interface CallOpts { code: string; name: string; token: string; identity: string; title: string; media: Media; excludeVoice: boolean; captions: boolean }
// A caption line is either the words as spoken (tl empty; tls = languages it is also being
// translated into) or the same speech translated into tl, carrying the spoken words it translates (of/oi).
interface Caption { id: string; pid: string; name: string; final: string; interim: string; done: boolean; t: number; lang: string; tl: string; tls: string[]; of: string; oi: string; seen: number }

// Packets are data from the network: keep only the fields we use, with the types we expect.
const str = (v: unknown, max: number) => (typeof v === 'string' ? v : '').slice(0, max);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Date.now());
const langs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 8).map((x) => x.slice(0, 8)) : []);
const sanitizeCaption = (d: Record<string, unknown>): Omit<Caption, 'seen'> => ({
  id: str(d.id, 64), pid: str(d.pid, 64), name: str(d.name, 60), final: str(d.final, 4000), interim: str(d.interim, 2000), done: d.done === true, t: num(d.t),
  lang: str(d.lang, 8), tl: str(d.tl, 8), tls: langs(d.tls), of: str(d.of, 4000), oi: str(d.oi, 2000),
});
const STALE_MS = 20_000; // a line still "in progress" with no update for this long was cut off: stop showing it
const sanitizeChat = (d: Record<string, unknown>): ChatMsg => ({ id: str(d.id, 64), t: num(d.t), pid: str(d.pid, 64), name: str(d.name, 60), text: str(d.text, 2000) });
type PanelName = 'people' | 'chat' | 'transcript' | 'info' | null;

// The captions agent is known by its participant kind, which only the server sets.
// (Attributes like role can be written by any participant, so they prove nothing.)
const isAgent = (p: Participant) => p.kind === ParticipantKind.AGENT;
const MAX_TILES = 16;

export function startCall(app: HTMLElement, o: CallOpts): () => void {
  document.body.className = 'dark';
  document.title = `${o.title} · realize`;
  const root = h(`
  <div class="call">
    <section class="stage" aria-label="Participants">
      <div class="chip" data-chip hidden><i class="pulse" aria-hidden="true"></i><span class="txt">This call is being transcribed</span><span class="txt-short">Transcribing</span><button data-chip-btn></button></div>
      <div class="notice" data-audio-notice hidden><span>Your browser paused call audio.</span><button class="btn btn-primary">Turn on audio</button></div>
      <div class="grid" data-grid></div>
      <div class="ctx-layer" data-ctx aria-live="polite"></div>
      <div class="captions" data-captions aria-live="off"><div class="sizer tip" data-sizer role="separator" aria-orientation="horizontal" tabindex="0" aria-label="Resize the video and the captions" data-tip="Drag to resize · double-click to reset"></div><p class="cap-empty" data-cap-empty>Captions show here when someone speaks.</p><div class="feed" data-feed></div><button class="jump" type="button" data-jump hidden>${icon('down', 16)}Latest</button></div>
    </section>
    <footer class="bar">
      <div class="left"><time data-time></time><i class="sep"></i><span class="code">${esc(o.title)}</span></div>
      <div class="center">
        <button class="cb tip" data-act="mic"></button>
        <button class="cb tip" data-act="cam"></button>
        <button class="cb tip" data-act="cc"></button>
        <button class="cb tip" data-act="ctx"></button>
        <button class="cb tip desk" data-act="share"></button>
        <button class="cb tip desk" data-act="hand"></button>
        <button class="cb tip" data-act="more" aria-label="More options" data-tip="More options" aria-haspopup="menu" aria-expanded="false">${icon('more')}<i class="dot" data-more-dot hidden></i></button>
        <button class="cb leave tip" data-act="leave" aria-label="Leave call" data-tip="Leave call">${icon('leave')}</button>
      </div>
      <div class="right">
        <button class="ib tip" data-panel="info" aria-label="Meeting details" data-tip="Meeting details">${icon('info')}</button>
        <button class="ib tip" data-panel="people" aria-label="People" data-tip="People">${icon('people')}<span class="count" data-count>1</span></button>
        <button class="ib tip" data-panel="chat" aria-label="Chat" data-tip="Chat">${icon('chat')}<i class="dot" data-unread hidden></i></button>
        <button class="ib tip" data-panel="transcript" aria-label="Transcript" data-tip="Transcript">${icon('transcript')}</button>
      </div>
    </footer>
  </div>`);
  app.append(root);
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const stage = $('.stage');
  const grid = $('[data-grid]');
  const capBox = $('[data-captions]');

  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
    videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    publishDefaults: { simulcast: true, dtx: true, red: true, screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 } },
  });

  const state = {
    panel: null as PanelName,
    ccOn: o.captions, // turned on before joining, from the pre-join screen
    ctxOn: store.contextOn, // context cards for names and terms the others say (off unless I turn it on)
    translate: store.translate, // read captions translated (off unless I turn it on)
    trLang: store.captionLang, // the language to translate into
    hand: false,
    exclude: o.excludeVoice,
    captions: new Map<string, Caption>(),
    lines: [] as Line[],
    chat: [] as ChatMsg[],
    unread: false,
    lastSpoke: new Map<string, number>(),
    joinedAt: Date.now(),
    left: false,
  };
  const audioEls = new Map<string, HTMLAudioElement>();

  // ---------- helpers ----------
  const humans = (): Participant[] => [room.localParticipant, ...Array.from(room.remoteParticipants.values()).filter((p) => !isAgent(p))];
  const agentHere = () => Array.from(room.remoteParticipants.values()).some(isAgent);
  // context cards need the speech transcribed too, even with the captions themselves hidden
  const anyoneWatching = () => humans().some((p) => p.attributes?.captions === '1' || p.attributes?.ctx === '1');
  const transcribing = () => agentHere() && anyoneWatching();
  const nameOf = (p: Participant) => p.name || p.identity;
  const pickColor = speakerColors();
  // before connecting, the local identity is empty: don't spend a colour on it
  const colorFor = (id: string) => (id ? pickColor(id, humans().map((p) => p.identity)) : '#b5bac1');
  const byJoin = () => humans().sort((a, b) => (a.joinedAt?.getTime() ?? 0) - (b.joinedAt?.getTime() ?? 0));
  const myTr = () => (state.translate ? state.trLang : ''); // language I read captions in ('' = as spoken)
  // (tr only while my captions show: context cards alone need no translation)
  const myAttributes = () => ({ captions: state.ccOn ? '1' : '0', ctx: state.ctxOn ? '1' : '0', no_transcribe: state.exclude ? '1' : '0', hand: state.hand ? '1' : '0', tr: state.ccOn ? myTr() : '' });
  // Which caption lines are mine to read: the translation into my language, or the words as spoken
  // when they aren't being translated into it (already in my language, or I read as spoken).
  const shown = (c: Omit<Caption, 'seen'>) => { const tr = myTr(); return tr ? (c.tl ? c.tl === tr : !c.tls.includes(tr)) : !c.tl; };
  // Attribute changes before the connection is up are sent by the connect step instead.
  const pushAttributes = async () => {
    if (room.state === ConnectionState.Connected) await room.localParticipant.setAttributes(myAttributes()).catch(() => {});
  };
  // say(): toasts from room events, silent once the call is over
  const say = (text: string, ms?: number) => { if (!state.left) toast(text, ms); };

  function setBtn(act: string, ic: string, label: string, cls: '' | 'on' | 'off') {
    const b = $<HTMLButtonElement>(`[data-act="${act}"]`);
    b.innerHTML = icon(ic as never);
    b.className = `cb tip ${cls} ${b.classList.contains('desk') ? 'desk' : ''}`.trim();
    b.setAttribute('aria-label', label);
    b.dataset.tip = label;
    b.setAttribute('aria-pressed', String(cls === 'on'));
  }

  function paintControls() {
    const lp = room.localParticipant;
    const mic = lp.isMicrophoneEnabled;
    const cam = lp.isCameraEnabled;
    const sharing = lp.isScreenShareEnabled;
    setBtn('mic', mic ? 'mic' : 'micOff', mic ? 'Turn off microphone (ctrl + d)' : 'Turn on microphone (ctrl + d)', mic ? '' : 'off');
    setBtn('cam', cam ? 'cam' : 'camOff', cam ? 'Turn off camera (ctrl + e)' : 'Turn on camera (ctrl + e)', cam ? '' : 'off');
    setBtn('cc', state.ccOn ? 'cc' : 'ccOff', state.ccOn ? 'Turn off captions (c)' : 'Turn on captions (c)', state.ccOn ? 'on' : '');
    setBtn('ctx', state.ctxOn ? 'ctx' : 'ctxOff', state.ctxOn ? 'Turn off context cards' : 'Turn on context cards', state.ctxOn ? 'on' : '');
    setBtn('share', sharing ? 'shareOff' : 'share', sharing ? 'Stop presenting' : 'Present now', sharing ? 'on' : '');
    setBtn('hand', 'hand', state.hand ? 'Lower hand' : 'Raise hand', state.hand ? 'on' : '');
    $('[data-count]').textContent = String(humans().length);
    $('[data-unread]').hidden = !state.unread;
    $('[data-more-dot]').hidden = !state.unread;
    root.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach((b) => {
      b.classList.toggle('active', b.dataset.panel === state.panel);
      b.setAttribute('aria-pressed', String(b.dataset.panel === state.panel));
    });
    paintChip();
  }

  function paintChip() {
    const chip = $('[data-chip]');
    chip.hidden = !transcribing();
    // the notice gets its own band at the top, so it never sits on a tile (and its speaking edge)
    if (stage.classList.contains('noted') !== !chip.hidden) { stage.classList.toggle('noted', !chip.hidden); schedule(); }
    const btn = $<HTMLButtonElement>('[data-chip-btn]');
    btn.textContent = state.exclude ? 'Include my voice' : 'Exclude my voice';
    chip.querySelector('.txt')!.textContent = state.exclude
      ? 'This call is being transcribed · your voice is excluded'
      : 'This call is being transcribed';
  }

  // ---------- tiles ----------
  interface TileSpec { key: string; p: Participant; pub?: TrackPublication; screen: boolean }

  function specs(): { screens: TileSpec[]; people: TileSpec[] } {
    const screens: TileSpec[] = [];
    const people: TileSpec[] = [];
    for (const p of humans()) {
      const ss = p.getTrackPublication(Track.Source.ScreenShare);
      if (ss && ss.track && !ss.isMuted) screens.push({ key: `${p.identity}:screen`, p, pub: ss, screen: true });
      people.push({ key: p.identity, p, pub: p.getTrackPublication(Track.Source.Camera), screen: false });
    }
    // most recent speakers first, you stay in view
    people.sort((a, b) => (state.lastSpoke.get(b.key) || 0) - (state.lastSpoke.get(a.key) || 0));
    return { screens, people };
  }

  const tileEls = new Map<string, HTMLElement>();

  function tileFor(s: TileSpec): HTMLElement {
    let el = tileEls.get(s.key);
    if (!el) {
      el = h(`<div class="tile ${s.screen ? 'screen' : ''} ${s.p instanceof LocalParticipant && !s.screen ? 'local' : ''}" data-key="${esc(s.key)}">
        <video playsinline muted autoplay></video>
        <div class="avatar"></div>
        <div class="name"></div>
        <div class="badges"></div>
        <i class="ring" aria-hidden="true"></i>
      </div>`);
      tileEls.set(s.key, el);
    }
    const video = el.querySelector('video')!;
    const track = s.pub?.track;
    const showVideo = !!track && !s.pub!.isMuted;
    if (showVideo && video.dataset.sid !== track!.sid) {
      track!.attach(video);
      video.dataset.sid = track!.sid || '';
    }
    if (!showVideo && video.dataset.sid) { video.srcObject = null; video.dataset.sid = ''; }
    video.hidden = !showVideo;
    const av = el.querySelector<HTMLElement>('.avatar')!;
    av.hidden = showVideo;
    av.textContent = initials(nameOf(s.p));
    av.style.background = colorFor(s.p.identity);
    if (!s.screen) el.style.setProperty('--pc', colorFor(s.p.identity)); // a camera-off tile takes a dim shade of the person's colour
    const you = s.p instanceof LocalParticipant;
    el.querySelector('.name')!.innerHTML = s.screen
      ? `${icon('share', 16)}<span>${esc(you ? 'You are presenting' : `${nameOf(s.p)} is presenting`)}</span>`
      : `<span>${esc(nameOf(s.p))}${you ? ' (You)' : ''}</span>`;
    const badges: string[] = [];
    if (!s.screen) {
      if (s.p.attributes?.hand === '1') badges.push(`<span class="badge hand" title="Hand raised">${icon('hand', 16)}</span>`);
      if (!s.p.isMicrophoneEnabled) badges.push(`<span class="badge" title="Microphone off">${icon('micOff', 16)}</span>`);
      if (transcribing() && s.p.attributes?.no_transcribe === '1') badges.push(`<span class="badge" title="Voice kept out of captions">${icon('excluded', 16)}</span>`);
    }
    el.querySelector('.badges')!.innerHTML = badges.join('');
    el.classList.toggle('speaking', !s.screen && s.p.isSpeaking && s.p.isMicrophoneEnabled);
    return el;
  }

  function layoutGrid(n: number, w: number, hgt: number, gap = 8) {
    let best = { cols: 1, tw: 0, th: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const maxW = (w - gap * (cols - 1)) / cols;
      const maxH = (hgt - gap * (rows - 1)) / rows;
      const tw = Math.min(maxW, (maxH * 16) / 9);
      // prefer side by side when it costs almost nothing in size
      if (tw > best.tw || (tw >= best.tw * 0.95 && cols > best.cols && rows <= best.cols)) best = { cols, tw, th: (tw * 9) / 16 };
    }
    // fill height a little more on tall screens (phones) instead of letterboxing
    if (w < 640 && n <= 4) best.th = Math.min((hgt - gap * (Math.ceil(n / best.cols) - 1)) / Math.ceil(n / best.cols), best.tw * 1.4);
    return best;
  }

  // While captions are on, the stage keeps a band free under the tiles for them, as wide as the stage.
  // The video starts small and the conversation gets most of the screen (owner's call, 05/12/2026); the
  // person can drag the divider on the captions' top edge to change the split, and that share is remembered.
  // Double-click (or Enter) on the divider goes back to the default split.
  let capBand = 0;
  const DEFAULT_SHARE = () => (state.translate ? 0.56 : 0.5);
  let capUser: number | null = store.capShare;
  const phoneW = () => window.innerWidth <= 640;
  const minBand = () => (state.translate ? (phoneW() ? 132 : 156) : (phoneW() ? 96 : 112)); // one caption plus its margins
  const stageH = () => stage.getBoundingClientRect().height;
  const maxBand = () => Math.max(minBand(), stageH() - (phoneW() ? 150 : 170)); // the video always keeps a usable strip
  function captionBand(): number {
    if (!state.ccOn) { capBand = 0; return 0; }
    capBand = Math.round(Math.min(maxBand(), Math.max(minBand(), (capUser ?? DEFAULT_SHARE()) * stageH())));
    capBox.style.setProperty('--cap-max', `${capBand - 16}px`);
    paintSizer();
    return capBand;
  }
  const sizer = $('[data-sizer]');
  function paintSizer() {
    const sh = stageH() || 1;
    const pct = (v: number) => String(Math.round((v / sh) * 100));
    sizer.setAttribute('aria-valuemin', pct(minBand()));
    sizer.setAttribute('aria-valuemax', pct(maxBand()));
    sizer.setAttribute('aria-valuenow', pct(capBand));
    sizer.setAttribute('aria-valuetext', `Captions take ${pct(capBand)}% of the screen${capUser == null ? ' (default)' : ''}`);
  }
  const setBand = (band: number) => {
    capUser = Math.min(maxBand(), Math.max(minBand(), band)) / (stageH() || 1);
    schedule();
  };
  const resetBand = () => { capUser = null; store.capShare = null; schedule(); };
  sizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    sizer.setPointerCapture(e.pointerId);
    stage.classList.add('resizing');
    const move = (ev: PointerEvent) => setBand(stage.getBoundingClientRect().bottom - ev.clientY);
    const up = () => {
      sizer.removeEventListener('pointermove', move);
      sizer.removeEventListener('pointerup', up);
      sizer.removeEventListener('pointercancel', up);
      stage.classList.remove('resizing');
      if (capUser != null) store.capShare = capUser;
    };
    sizer.addEventListener('pointermove', move);
    sizer.addEventListener('pointerup', up);
    sizer.addEventListener('pointercancel', up);
  });
  sizer.addEventListener('dblclick', resetBand);
  sizer.addEventListener('keydown', (e) => {
    const step = stageH() * 0.05;
    if (e.key === 'ArrowUp') setBand(capBand + step);
    else if (e.key === 'ArrowDown') setBand(capBand - step);
    else if (e.key === 'PageUp' || e.key === 'End') setBand(maxBand());
    else if (e.key === 'PageDown' || e.key === 'Home') setBand(minBand());
    else if (e.key === 'Enter') { e.preventDefault(); resetBand(); return; }
    else return;
    e.preventDefault();
    store.capShare = capUser;
  });

  function render() {
    if (state.left) return;
    byJoin().forEach((p) => colorFor(p.identity));
    const band = captionBand();
    stage.style.setProperty('--cap-band', `${band}px`);
    stage.classList.toggle('cc', band > 0); // tiles sit just above the captions, not adrift mid-stage
    const { screens, people } = specs();
    const sharing = screens.length > 0;
    stage.classList.toggle('sharing', sharing);
    const keep = new Set<string>();

    if (sharing) {
      let main = grid.querySelector<HTMLElement>('.main');
      let strip = grid.querySelector<HTMLElement>('.strip');
      if (!main || !strip) {
        grid.replaceChildren();
        main = h('<div class="main"></div>');
        strip = h('<div class="strip"></div>');
        grid.append(main, strip);
      }
      grid.style.display = 'contents';
      const big = tileFor(screens[0]);
      keep.add(screens[0].key);
      if (big.parentElement !== main) main.replaceChildren(big);
      const rest = [...screens.slice(1), ...people];
      const els = rest.map((s) => { keep.add(s.key); const e = tileFor(s); e.style.removeProperty('--tw'); e.style.removeProperty('--th'); return e; });
      strip.replaceChildren(...els);
    } else {
      grid.style.display = '';
      if (grid.querySelector('.main')) grid.replaceChildren();
      const shown = people.length > MAX_TILES ? people.slice(0, MAX_TILES - 1) : people;
      const extra = people.length - shown.length;
      const n = shown.length + (extra ? 1 : 0);
      const r = grid.getBoundingClientRect();
      const { tw, th } = layoutGrid(n, r.width, r.height);
      const els = shown.map((s) => { keep.add(s.key); const e = tileFor(s); e.style.setProperty('--tw', `${tw}px`); e.style.setProperty('--th', `${th}px`); return e; });
      if (extra) {
        const more = h(`<div class="tile more" style="--tw:${tw}px;--th:${th}px">${extra} others</div>`);
        els.push(more);
      }
      // only move nodes when order/content changed, so videos keep playing
      const cur = Array.from(grid.children);
      if (cur.length !== els.length || cur.some((c, i) => c !== els[i])) grid.replaceChildren(...els);
    }
    for (const [k, el] of tileEls) if (!keep.has(k)) { el.querySelector('video')!.srcObject = null; el.remove(); tileEls.delete(k); }
    paintControls();
    if (state.panel === 'people') drawPanel();
  }

  let rafPending = false;
  const schedule = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; render(); });
  };
  const ro = new ResizeObserver(schedule);
  ro.observe(stage);

  // ---------- captions ----------
  // A running conversation, not a few lines that come and go: what each person says flows on as one
  // paragraph per turn (a new turn when someone else speaks), the newest words at the bottom, and the
  // earlier turns stay above for a few minutes, so a long or paused train of thought reads whole.
  // The box scrolls itself as words arrive; scroll up to reread, "Latest" brings it back.
  const KEEP_MS = 180_000; // a finished line stays in the conversation this long
  const KEEP_N = 60;
  const feed = $('[data-feed]');
  const jump = $<HTMLButtonElement>('[data-jump]');
  const turnEls = new Map<string, HTMLElement>(); // first line id of a turn -> its element
  const segEls = new Map<string, HTMLElement>(); // line id -> its element
  const spokeIn = new Map<string, string>(); // speaker -> language of their last line
  let follow = true; // keep the newest words in view (off while someone reads back)
  const atEnd = () => feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 8;
  const paintScroll = () => {
    jump.hidden = follow;
    capBox.classList.toggle('clipped', feed.scrollTop > 2); // older words fade out at the top edge instead of being cut
  };
  feed.addEventListener('scroll', () => { follow = atEnd(); paintScroll(); }, { passive: true });
  jump.addEventListener('click', () => { follow = true; feed.scrollTop = feed.scrollHeight; paintScroll(); });
  function drawCaptions() {
    const now = Date.now();
    const list = Array.from(state.captions.values())
      .filter((c) => state.ccOn && shown(c) && (c.done || now - c.seen < STALE_MS) && !!(c.final || c.interim || c.of || c.oi))
      .sort((a, b) => a.t - b.t)
      .slice(-KEEP_N);
    const turns: { key: string; pid: string; name: string; segs: typeof list }[] = [];
    for (const c of list) {
      const last = turns[turns.length - 1];
      if (last && last.pid === c.pid) last.segs.push(c);
      else turns.push({ key: c.id, pid: c.pid, name: c.pid === o.identity ? 'You' : c.name, segs: [c] });
    }
    const wantTurns = new Set(turns.map((t) => t.key));
    for (const [k, el] of turnEls) if (!wantTurns.has(k)) { el.remove(); turnEls.delete(k); }
    const wantSegs = new Set(list.map((c) => c.id));
    for (const [k, el] of segEls) if (!wantSegs.has(k)) { el.remove(); segEls.delete(k); }
    turns.forEach((t, i) => {
      let el = turnEls.get(t.key);
      if (!el) {
        el = h(`<section class="turn"><b class="who"><i style="background:${colorFor(t.pid)}"></i><span>${esc(t.name)}</span></b><div class="segs"></div></section>`);
        turnEls.set(t.key, el);
      }
      el.classList.toggle('last', i === turns.length - 1);
      el.classList.toggle('pairs', !!t.segs[0].tl && !!(t.segs[0].of || t.segs[0].oi));
      const box = el.querySelector<HTMLElement>('.segs')!;
      t.segs.forEach((c, j) => {
        let seg = segEls.get(c.id);
        if (!seg) {
          seg = h('<div class="seg"><p class="src" dir="auto" hidden><span class="fin"></span><span class="interim"></span></p>'
            + '<p class="tr" dir="auto"><span class="fin"></span><span class="interim"></span></p></div>');
          segEls.set(c.id, seg);
        }
        // a translated line: what was said on top, the translation under it (dots until it lands)
        const pair = !!c.tl && !!(c.of || c.oi);
        seg.classList.toggle('pair', pair);
        seg.classList.toggle('live', !c.done);
        const src = seg.querySelector<HTMLElement>('p.src')!;
        src.hidden = !pair;
        src.dataset.lang = spokeIn.get(c.pid) || '';
        seg.dataset.who = c.name;
        src.querySelector('.fin')!.textContent = pair ? c.of : '';
        src.querySelector('.interim')!.textContent = pair ? c.oi : '';
        const tr = seg.querySelector<HTMLElement>('p.tr')!;
        tr.dataset.lang = c.tl || c.lang || spokeIn.get(c.pid) || '';
        tr.classList.toggle('waiting', pair && !c.done && !c.final && !c.interim);
        tr.querySelector('.fin')!.textContent = c.final;
        tr.querySelector('.interim')!.textContent = c.interim;
        if (box.children[j] !== seg) box.insertBefore(seg, box.children[j] || null);
      });
      while (box.children.length > t.segs.length) box.lastElementChild!.remove();
      if (feed.children[i] !== el) feed.insertBefore(el, feed.children[i] || null);
    });
    capBox.classList.toggle('has', turns.length > 0);
    capBox.classList.toggle('on', state.ccOn);
    if (follow) feed.scrollTop = feed.scrollHeight;
    paintScroll();
    for (const [id, c] of state.captions) if (now - c.seen > (c.done ? KEEP_MS : 60_000)) state.captions.delete(id);
    if (state.captions.size > KEEP_N * 3) {
      const old = Array.from(state.captions.values()).sort((a, b) => a.t - b.t).slice(0, state.captions.size - KEEP_N * 3);
      for (const c of old) state.captions.delete(c.id);
    }
  }
  const capTimer = setInterval(drawCaptions, 1000);

  // ---------- context cards ----------
  const heardIds = new Set<string>();
  const cards = contextCards({
    token: o.token,
    layer: $('[data-ctx]'),
    names: () => humans().map(nameOf),
    readLang: () => store.captionLang,
  });
  // Finished lines from the others, as spoken, feed the cards. Not my own words (I know what I said), except
  // while I'm alone in the call: then I'm trying it out, and my words are all there is.
  function heard(c: Omit<Caption, 'seen'>) {
    if (c.tl || !c.lang) return;
    spokeIn.set(c.pid, c.lang);
    const mine = c.pid === o.identity;
    if (!state.ctxOn || !c.done || !c.final || heardIds.has(c.id) || (mine && humans().length > 1)) return;
    heardIds.add(c.id);
    if (heardIds.size > 500) heardIds.clear();
    cards.heard({ text: c.final, lang: c.lang, who: mine ? 'You' : c.name });
  }
  // Click a word in the captions to look it up (a drag that selects text is left alone).
  feed.addEventListener('click', (e) => {
    if (!getSelection()?.isCollapsed) return;
    const p = (e.target as HTMLElement).closest<HTMLElement>('p[data-lang]');
    if (!p) return;
    const hit = wordAt(e.clientX, e.clientY);
    if (!hit || !p.contains(hit.node)) return;
    void cards.lookup(hit.word, p.dataset.lang || '', p.textContent || '', p.closest<HTMLElement>('[data-who]')?.dataset.who || '');
  });

  async function setContext(on: boolean) {
    state.ctxOn = on;
    store.contextOn = on;
    await pushAttributes();
    if (on) {
      api.startCaptions(o.token).catch(() => say("Context cards couldn't start. Try again in a moment."));
      toast(`Context cards on: names and terms you may not know get a short explanation as people talk.${transcribing() ? '' : ' Everyone in the call can see that speech is being transcribed.'}`, 6000);
    } else cards.clear();
    paintControls();
    schedule();
  }

  function onCaption(c: Omit<Caption, 'seen'>) {
    state.captions.set(c.id, { ...c, seen: Date.now() });
    heard(c);
    if (!shown(c)) return;
    if (c.done && (c.final || (c.tl && c.of))) {
      state.lines.push({ t: c.t, pid: c.pid, name: c.name, text: c.final, ...(c.tl && c.of ? { orig: c.of } : {}) });
      if (state.panel === 'transcript') drawPanel();
    } else if (state.panel === 'transcript') drawLive();
    drawCaptions();
  }

  async function setCaptions(on: boolean) {
    state.ccOn = on;
    await pushAttributes();
    if (on) {
      api.startCaptions(o.token).catch(() => say("Captions couldn't start. Try again in a moment."));
      if (!transcribing()) toast('Captions on. Everyone in the call can see that speech is being transcribed.', 5000);
    }
    paintControls();
    drawCaptions();
    schedule();
    if (state.panel === 'transcript') drawPanel();
  }

  async function setTranslate(on: boolean, lang = state.trLang) {
    if (!CAPTION_LANGS.includes(lang)) return;
    state.translate = on;
    state.trLang = lang;
    store.translate = on;
    store.captionLang = lang;
    schedule(); // pairs get a slightly taller default band than plain lines
    await pushAttributes();
    toast(on ? `Captions are translated into ${langName(lang)} for you.` : 'Translation off. Captions show what was said.');
    drawCaptions();
    if (state.panel === 'transcript') drawPanel();
  }

  async function setExclude(v: boolean) {
    state.exclude = v;
    store.excludeVoice = v;
    await pushAttributes();
    toast(v ? 'Your voice is kept out of captions.' : 'Your voice is included in captions.');
    paintControls();
    render();
    if (state.panel) drawPanel();
  }

  // ---------- panels ----------
  let panelEl: HTMLElement | null = null;

  function openPanel(name: PanelName) {
    state.panel = state.panel === name ? null : name;
    panelEl?.remove();
    panelEl = null;
    if (state.panel) {
      panelEl = h(`<aside class="panel" aria-label="${state.panel}"></aside>`);
      root.append(panelEl);
      if (state.panel === 'chat') { state.unread = false; void loadChat(); }
      drawPanel();
    }
    paintControls();
    schedule();
  }

  function panelHead(title: string) {
    return `<header><h2>${title}</h2><button class="close" data-close aria-label="Close">${icon('x')}</button></header>`;
  }

  function drawPanel() {
    if (!panelEl || !state.panel) return;
    const p = state.panel;
    if (p === 'people') {
      const list = humans();
      panelEl.innerHTML = `${panelHead('People')}<div class="body">
        ${transcribing() ? `<p class="lead on">Captions are on for ${humans().filter((x) => x.attributes?.captions === '1').length} of ${list.length}. Speech is being transcribed.</p>` : ''}
        <p class="sect">In the call · ${list.length}</p>
        ${list.map((x) => `<div class="person">
          <span class="avatar" style="background:${colorFor(x.identity)}">${esc(initials(nameOf(x)))}</span>
          <span class="nm"><b>${esc(nameOf(x))}${x instanceof LocalParticipant ? ' (You)' : ''}</b>${x.attributes?.no_transcribe === '1' ? '<span>Voice kept out of captions</span>' : ''}</span>
          <span class="st">${x.attributes?.hand === '1' ? `<span class="hand" title="Hand raised">${icon('hand', 18)}</span>` : ''}${x.isMicrophoneEnabled ? icon('mic', 18) : icon('micOff', 18)}</span>
        </div>`).join('')}
      </div>`;
    } else if (p === 'chat') {
      panelEl.innerHTML = `${panelHead('In-call messages')}<div class="body">
        <p class="lead">Messages stay in this room. People who join later can read them.</p>
        <div class="msgs" data-msgs>${state.chat.length ? state.chat.map((m, i) => msgHtml(m, state.chat[i - 1])).join('') : '<div class="empty"><b>No messages yet</b>Say hello to everyone in the call.</div>'}</div>
      </div>
      <div class="compose"><form novalidate><input name="text" placeholder="Send a message" maxlength="2000" autocomplete="off" aria-label="Message" /><button type="submit" disabled aria-label="Send">${icon('send')}</button></form></div>`;
      const form = panelEl.querySelector('form')!;
      const input = form.querySelector('input')!;
      const send = form.querySelector('button')!;
      input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = ''; send.disabled = true;
        try { await api.sendChat(o.token, text); } catch { toast("Message didn't send. Try again."); input.value = text; send.disabled = false; }
      });
      const body = panelEl.querySelector('.body')!;
      body.scrollTop = body.scrollHeight;
      input.focus();
    } else if (p === 'transcript') {
      const running = transcribing();
      panelEl.innerHTML = `${panelHead('Transcript')}
      <div class="tools">
        <button class="btn btn-outline" data-dl>${icon('download', 18)}Download</button>
        <button class="btn ${state.ccOn ? 'btn-outline' : 'btn-primary'}" data-cc-toggle>${icon(state.ccOn ? 'ccOff' : 'cc', 18)}${state.ccOn ? 'Turn off captions' : 'Turn on captions'}</button>
        <button class="btn btn-outline" data-lang aria-label="Translated captions: ${state.translate ? esc(langName(state.trLang)) : 'off'}">${icon('language', 18)}${state.translate ? esc(langName(state.trLang)) : 'Translate'}</button>
      </div>
      <div class="body">
        <p class="lead ${running ? 'on' : ''}">${running
          ? `Speech is being transcribed${state.translate ? ` and translated for you into ${esc(langName(state.trLang))}` : ''}. ${state.exclude ? 'Your voice is kept out.' : 'You can keep your voice out from More options.'}`
          : 'Captions are off. Turn them on to start a transcript. Everyone in the call will see that they are on.'}</p>
        <div class="lines" data-lines>${state.lines.length ? state.lines.map(lineHtml).join('') : '<div class="empty"><b>Nothing transcribed yet</b>Lines appear here as people talk.</div>'}</div>
        <div class="lines" data-live style="margin-top:12px"></div>
      </div>`;
      panelEl.querySelector('[data-dl]')!.addEventListener('click', download);
      panelEl.querySelector('[data-cc-toggle]')!.addEventListener('click', () => void setCaptions(!state.ccOn));
      panelEl.querySelector('[data-lang]')!.addEventListener('click', () => void openSettings('lang'));
      drawLive();
      const body = panelEl.querySelector('.body')!;
      body.scrollTop = body.scrollHeight;
    } else if (p === 'info') {
      const link = roomLink(o.code);
      panelEl.innerHTML = `${panelHead('Meeting details')}<div class="body">
        <p class="sect">Joining info</p>
        <p style="margin:4px 0 12px;font-size:14px;overflow-wrap:anywhere">${esc(link)}</p>
        <button class="btn btn-text" data-copy style="padding:0 8px">${icon('copy', 18)}Copy joining info</button>
        <p class="sect" style="margin-top:24px">Captions</p>
        <p style="font-size:14px;color:var(--ink-2);margin:4px 0">Captions run only while someone has them on. Each person's microphone is transcribed separately, and only speech is sent, not silence.</p>
        <p style="font-size:14px;color:var(--ink-2);margin:12px 0 4px">Anyone can also read captions translated into their own language, under More options › Translate captions. It's off unless you turn it on, and only you see it. Translation lands a moment behind the words.</p>
        <p class="sect" style="margin-top:24px">Context cards</p>
        <p style="font-size:14px;color:var(--ink-2);margin:4px 0">Turn them on with the light bulb: when someone mentions a company, a person or a term you may not know, a short card explains it. Your team's own terms come from the glossary, the rest from Wikidata and Wikipedia. Click any word in the captions to look it up yourself. Only you see your cards, and they need speech transcribed, so everyone sees that it is.</p>
      </div>`;
      panelEl.querySelector('[data-copy]')!.addEventListener('click', async (e) => {
        await navigator.clipboard.writeText(link).catch(() => {});
        (e.currentTarget as HTMLElement).innerHTML = `${icon('check', 18)}Copied`;
      });
    }
    panelEl.querySelector('[data-close]')?.addEventListener('click', () => openPanel(null));
  }

  function drawLive() {
    const live = panelEl?.querySelector('[data-live]');
    if (!live) return;
    live.innerHTML = Array.from(state.captions.values()).filter((c) => !c.done && shown(c) && Date.now() - c.seen < STALE_MS && (c.final || c.interim || c.of || c.oi))
      .map((c) => `<div class="line live"><time>${clock(c.t)}</time><b style="color:${colorFor(c.pid)}">${esc(c.name)}</b>${c.tl && (c.of || c.oi) ? `<p class="src">${esc(c.of + c.oi)}</p>` : ''}${c.final || c.interim ? `<p>${esc(c.final + c.interim)}</p>` : ''}</div>`).join('');
  }

  const msgHtml = (m: ChatMsg, prev?: ChatMsg) => (prev && prev.pid === m.pid && m.t - prev.t < 5 * 60_000)
    ? `<div class="msg cont"><p>${esc(m.text)}</p></div>`
    : `<div class="msg"><div class="hd"><b>${esc(m.pid === o.identity ? 'You' : m.name)}</b><time>${clock(m.t)}</time></div><p>${esc(m.text)}</p></div>`;
  // a translated line: what was said on top, the translation under it
  const lineHtml = (l: Line) => `<div class="line${l.orig ? ' pair' : ''}"><time>${clock(l.t)}</time><b style="color:${colorFor(l.pid)}">${esc(l.name)}</b>${l.orig ? `<p class="src">${esc(l.orig)}</p>` : ''}${l.text ? `<p>${esc(l.text)}</p>` : ''}</div>`;

  async function loadChat() {
    try {
      const r = await api.chat(o.token);
      const ids = new Set(state.chat.map((m) => m.id));
      state.chat = [...r.messages.filter((m) => !ids.has(m.id)), ...state.chat].sort((a, b) => a.t - b.t);
      if (state.panel === 'chat') drawPanel();
    } catch { /* keep what we have */ }
  }

  function onChat(m: ChatMsg) {
    if (state.chat.some((x) => x.id === m.id)) return;
    state.chat.push(m);
    if (state.panel === 'chat') {
      const box = panelEl!.querySelector('[data-msgs]')!;
      if (box.querySelector('.empty')) box.innerHTML = '';
      box.insertAdjacentHTML('beforeend', msgHtml(m, state.chat[state.chat.length - 2]));
      const body = panelEl!.querySelector('.body')!;
      body.scrollTop = body.scrollHeight;
    } else if (m.pid !== o.identity) {
      state.unread = true;
      say(`${m.name}: ${m.text.slice(0, 80)}`);
      paintControls();
    }
  }

  async function download() {
    try {
      const blob = await api.transcriptFile(o.token);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `transcript-${o.code}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch { toast("Couldn't download the transcript. Try again."); }
  }

  // ---------- more menu and settings ----------
  let menu: HTMLElement | null = null;
  function closeMenu() { menu?.remove(); menu = null; $('[data-act="more"]').setAttribute('aria-expanded', 'false'); }
  function openMenu(anchor: HTMLElement) {
    if (menu) { closeMenu(); return; }
    menu = h(`<div class="menu" role="menu">
      <button role="menuitem" data-m="share" class="mob">${icon('share')}${room.localParticipant.isScreenShareEnabled ? 'Stop presenting' : 'Present now'}</button>
      <button role="menuitem" data-m="hand" class="mob">${icon('hand')}${state.hand ? 'Lower hand' : 'Raise hand'}</button>
      <hr class="mob" />
      <button role="menuitem" data-m="people" class="mob">${icon('people')}People<span class="aux">${humans().length}</span></button>
      <button role="menuitem" data-m="chat" class="mob">${icon('chat')}Chat${state.unread ? '<i class="dot" aria-label="New messages"></i>' : ''}</button>
      <button role="menuitem" data-m="transcript" class="mob">${icon('transcript')}Transcript</button>
      <button role="menuitem" data-m="info" class="mob">${icon('info')}Meeting details</button>
      <hr class="mob" />
      <button role="menuitem" data-m="ctx">${icon('ctx')}Context cards<span class="state ${state.ctxOn ? 'on' : ''}">${state.ctxOn ? 'On' : 'Off'}</span></button>
      <button role="menuitem" data-m="glossary">${icon('book')}Edit glossary</button>
      <div class="mrow" role="none"><button role="menuitem" data-m="translate">${icon('language')}Translate captions</button><button role="menuitem" class="pick${state.translate ? ' on' : ''}" data-m="trlang" aria-haspopup="menu" aria-label="${state.translate ? `Translating into ${esc(langName(state.trLang))}. Change the language` : 'Translation is off. Choose a language'}">${state.translate ? esc(langName(state.trLang)) : 'Off'}${icon('chevron', 14)}</button></div>
      <button role="menuitem" data-m="exclude">${icon('excluded')}Keep my voice out of captions<span class="state ${state.exclude ? 'on' : ''}">${state.exclude ? 'On' : 'Off'}</span></button>
      <button role="menuitem" data-m="download">${icon('download')}Download transcript</button>
      <button role="menuitem" data-m="copy">${icon('link')}Copy meeting link</button>
      <hr />
      <button role="menuitem" data-m="settings">${icon('settings')}Settings</button>
    </div>`);
    if (window.innerWidth > 640) menu.querySelectorAll('.mob').forEach((b) => b.remove());
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - 150, window.innerWidth - 308))}px`;
    root.append(menu);
    $('[data-act="more"]').setAttribute('aria-expanded', 'true');
    (menu.querySelector('button') as HTMLButtonElement).focus();
    menu.addEventListener('click', async (e) => {
      const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m;
      if (m === 'trlang') { showLangMenu(anchor); return; }
      closeMenu();
      if (m === 'exclude') await setExclude(!state.exclude);
      else if (m === 'download') await download();
      else if (m === 'copy') { await navigator.clipboard.writeText(roomLink(o.code)).catch(() => {}); toast('Meeting link copied'); }
      else if (m === 'settings') openSettings();
      else if (m === 'translate') await setTranslate(!state.translate);
      else if (m === 'ctx') await setContext(!state.ctxOn);
      else if (m === 'glossary') window.open(`${BASE}glossary`, '_blank', 'noopener');
      else if (m === 'share') await toggleShare();
      else if (m === 'hand') await toggleHand();
      else if ((m === 'people' || m === 'chat' || m === 'transcript' || m === 'info') && state.panel !== m) openPanel(m);
    });
  }

  /** The language list behind the green language in the menu: pick what captions are translated into, or turn
   *  translation off. It takes the menu's place; Back returns to the menu. */
  function showLangMenu(anchor: HTMLElement) {
    if (!menu) return;
    const cur = state.translate ? state.trLang : '';
    const item = (c: string) => {
      const native = langNative(c);
      const key = `${langName(c)} ${native} ${c}`.toLowerCase();
      return `<button role="menuitemradio" aria-checked="${c === cur}" data-lang="${c}" data-k="${esc(key)}">${flagImg(c, 'lm-flag') || '<i class="lm-flag"></i>'}<span class="lm-name">${esc(langName(c))}${native ? `<small lang="${c}">${esc(native)}</small>` : ''}</span>${c === cur ? icon('check', 16) : ''}</button>`;
    };
    const langs = [...CAPTION_LANGS].sort((a, b) => langName(a).localeCompare(langName(b), 'en'));
    const lm = h(`<div class="menu lang-menu" role="menu" aria-label="Translate captions into">
      <div class="lm-head"><button type="button" class="lm-back" data-back aria-label="Back to more options">${icon('back', 18)}</button><b>Translate captions into</b></div>
      <label class="lm-search">${icon('search', 16)}<input type="search" data-search placeholder="Search languages" aria-label="Search languages" autocomplete="off" spellcheck="false" enterkeyhint="go" /></label>
      <button role="menuitemradio" class="lm-off" aria-checked="${!cur}" data-lang="">${icon('transcript', 18)}<span class="lm-name">Off<small>Captions as spoken</small></span>${!cur ? icon('check', 16) : ''}</button>
      <hr />
      <div class="lm-list" role="group" aria-label="Languages">${langs.map(item).join('')}<p class="lm-empty" data-empty hidden>No language matches that.</p></div>
    </div>`);
    lm.style.left = menu.style.left;
    menu.replaceWith(lm);
    menu = lm;
    const list = lm.querySelector<HTMLElement>('.lm-list')!;
    const search = lm.querySelector<HTMLInputElement>('[data-search]')!;
    const empty = lm.querySelector<HTMLElement>('[data-empty]')!;
    const visible = () => [...list.querySelectorAll<HTMLElement>('[data-lang]:not([hidden])')];
    search.addEventListener('input', () => {
      const v = search.value.trim().toLowerCase();
      list.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) => { b.hidden = !!v && !b.dataset.k!.includes(v); });
      empty.hidden = visible().length > 0;
      list.scrollTop = 0;
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); visible()[0]?.click(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); visible()[0]?.focus(); }
    });
    lm.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-back]')) { closeMenu(); openMenu(anchor); return; }
      const b = t.closest<HTMLElement>('[data-lang]');
      if (!b) return;
      const l = b.dataset.lang!;
      closeMenu();
      if (!l) { if (state.translate) void setTranslate(false); }
      else if (!state.translate || l !== state.trLang) void setTranslate(true, l);
    });
    const checked = list.querySelector<HTMLElement>('[aria-checked="true"]');
    if (checked) list.scrollTop = Math.max(0, checked.offsetTop - list.clientHeight / 2 + checked.offsetHeight / 2);
    // a mouse gets the search box; on a phone that would pop the keyboard over the list
    (matchMedia('(pointer: fine)').matches ? search : (checked || lm.querySelector<HTMLElement>('[data-lang]'))!).focus({ preventScroll: true });
  }

  async function openSettings(focus?: 'lang') {
    const langOptions = [...CAPTION_LANGS].sort((a, b) => langName(a).localeCompare(langName(b), 'en'))
      .map((c) => { const native = langNative(c); return `<option value="${c}" ${c === state.trLang ? 'selected' : ''}>${esc(langName(c))}${native ? ` · ${esc(native)}` : ''}</option>`; })
      .join('');
    const dlg = h(`<dialog class="settings" aria-labelledby="set-h">
      <header><h2 id="set-h">Settings</h2><button class="close panel-close" data-x aria-label="Close" style="width:40px;height:40px;border:0;border-radius:50%;background:transparent;display:grid;place-items:center;color:var(--ink-2)">${icon('x')}</button></header>
      <div class="body">
        <label class="sel">Microphone<select data-k="audioinput"></select></label>
        <label class="sel">Speaker<select data-k="audiooutput"></select></label>
        <label class="sel">Camera<select data-k="videoinput"></select></label>
        <p class="sect">Captions</p>
        <label class="check"><input type="checkbox" data-tr ${state.translate ? 'checked' : ''}/><span>Translate captions for me<small>Speech in another language is translated as it's transcribed, a moment behind the words. Only you see this.</small></span></label>
        <label class="sel">Translate into<select data-lang ${state.translate ? '' : 'disabled'}>${langOptions}</select></label>
        <label class="check"><input type="checkbox" data-ex ${state.exclude ? 'checked' : ''}/><span>Keep my voice out of captions<small>Your speech isn't sent for transcription, even when others have captions on.</small></span></label>
      </div></dialog>`) as HTMLDialogElement;
    document.body.append(dlg);
    const langSel = dlg.querySelector<HTMLSelectElement>('[data-lang]')!;
    const trBox = dlg.querySelector<HTMLInputElement>('[data-tr]')!;
    trBox.addEventListener('change', () => { langSel.disabled = !trBox.checked; void setTranslate(trBox.checked, langSel.value); });
    langSel.addEventListener('change', () => void setTranslate(true, langSel.value));
    for (const kind of ['audioinput', 'audiooutput', 'videoinput'] as MediaDeviceKind[]) {
      const sel = dlg.querySelector<HTMLSelectElement>(`[data-k="${kind}"]`)!;
      const list = await Room.getLocalDevices(kind).catch(() => [] as MediaDeviceInfo[]);
      const active = room.getActiveDevice(kind);
      sel.innerHTML = list.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === active ? 'selected' : ''}>${esc(d.label || `Device ${i + 1}`)}</option>`).join('') || '<option>System default</option>';
      sel.addEventListener('change', () => room.switchActiveDevice(kind, sel.value).catch(() => toast("Couldn't switch device.")));
    }
    dlg.querySelector<HTMLInputElement>('[data-ex]')!.addEventListener('change', (e) => void setExclude((e.target as HTMLInputElement).checked));
    dlg.querySelector('[data-x]')!.addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    if (focus === 'lang') (state.translate ? langSel : trBox).focus();
  }

  async function toggleShare() {
    const on = !room.localParticipant.isScreenShareEnabled;
    try {
      await room.localParticipant.setScreenShareEnabled(on, { audio: true, selfBrowserSurface: 'exclude', surfaceSwitching: 'include' });
    } catch (e) {
      if ((e as Error).name !== 'NotAllowedError') toast("Couldn't start presenting.");
    }
    render();
  }

  async function toggleHand() {
    state.hand = !state.hand;
    await pushAttributes();
    render();
  }

  // ---------- actions ----------
  root.querySelector('.bar')!.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    const panel = t.closest<HTMLElement>('[data-panel]')?.dataset.panel as PanelName | undefined;
    const lp = room.localParticipant;
    if (panel) return openPanel(panel);
    if (act !== 'more') closeMenu();
    if (act === 'mic') { await lp.setMicrophoneEnabled(!lp.isMicrophoneEnabled).catch(() => toast("Couldn't use the microphone.")); render(); }
    else if (act === 'cam') { await lp.setCameraEnabled(!lp.isCameraEnabled).catch(() => toast("Couldn't use the camera.")); render(); }
    else if (act === 'cc') await setCaptions(!state.ccOn);
    else if (act === 'ctx') await setContext(!state.ctxOn);
    else if (act === 'share') await toggleShare();
    else if (act === 'hand') await toggleHand();
    else if (act === 'more') openMenu(t.closest('[data-act]')!);
    else if (act === 'leave') await leave();
  });
  $('[data-chip-btn]').addEventListener('click', () => void setExclude(!state.exclude));
  $('[data-audio-notice] button').addEventListener('click', () => { void room.startAudio(); });

  const onKey = (e: KeyboardEvent) => {
    const typing = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); $('[data-act="mic"]').click(); }
    else if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); $('[data-act="cam"]').click(); }
    else if (!typing && !mod && e.key.toLowerCase() === 'c') void setCaptions(!state.ccOn);
    else if (e.key === 'Escape') { if (menu) closeMenu(); }
  };
  document.addEventListener('keydown', onKey);
  const onDocClick = (e: MouseEvent) => { if (menu && !(e.target as HTMLElement).closest('.menu, [data-act="more"]')) closeMenu(); };
  document.addEventListener('click', onDocClick);

  const timeEl = $('[data-time]');
  const tick = () => { timeEl.textContent = clock(); };
  tick();
  const clockTimer = setInterval(tick, 10_000);

  // ---------- room events ----------
  room
    .on(RoomEvent.ParticipantConnected, (p) => { if (!isAgent(p)) say(`${nameOf(p)} joined`); schedule(); })
    .on(RoomEvent.ParticipantDisconnected, (p) => { if (!isAgent(p)) say(`${nameOf(p)} left`); schedule(); })
    .on(RoomEvent.TrackSubscribed, (track, _pub, p) => {
      if (track.kind === Track.Kind.Audio) {
        const el = track.attach() as HTMLAudioElement;
        el.dataset.pid = p.identity;
        if (o.media.speaker && 'setSinkId' in el) void (el as HTMLAudioElement & { setSinkId(id: string): Promise<void> }).setSinkId(o.media.speaker).catch(() => {});
        document.body.append(el);
        audioEls.set(track.sid || p.identity, el);
      }
      schedule();
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) { track.detach().forEach((el) => el.remove()); audioEls.delete(track.sid || ''); }
      schedule();
    })
    .on(RoomEvent.TrackMuted, schedule)
    .on(RoomEvent.TrackUnmuted, schedule)
    .on(RoomEvent.LocalTrackPublished, schedule)
    .on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
      if (pub.source === Track.Source.ScreenShare) say('You stopped presenting');
      schedule();
    })
    .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      const now = Date.now();
      for (const s of speakers) state.lastSpoke.set(s.identity, now);
      schedule();
    })
    .on(RoomEvent.ParticipantAttributesChanged, (changed, p) => {
      if (changed.hand === '1' && !(p instanceof LocalParticipant)) say(`${nameOf(p)} raised a hand`);
      if (changed.captions === '1' && !(p instanceof LocalParticipant) && !state.ccOn) {
        say(`${nameOf(p)} turned on captions. Speech in this call is being transcribed.`, 6000);
      } else if (changed.ctx === '1' && !(p instanceof LocalParticipant) && !state.ccOn && !state.ctxOn && p.attributes?.captions !== '1') {
        say(`${nameOf(p)} turned on context cards. Speech in this call is being transcribed.`, 6000);
      }
      schedule();
      if (state.panel === 'transcript') drawPanel();
    })
    .on(RoomEvent.DataReceived, (payload, from, _kind, topic) => {
      try {
        const data = JSON.parse(new TextDecoder().decode(payload));
        // captions only from the agent; chat only from the server (no sender participant)
        if (topic === 'captions' && from && isAgent(from)) onCaption(sanitizeCaption(data));
        else if (topic === 'chat' && !from) onChat(sanitizeChat(data));
      } catch { /* ignore malformed packets */ }
    })
    .on(RoomEvent.AudioPlaybackStatusChanged, () => { $('[data-audio-notice]').hidden = room.canPlaybackAudio; })
    .on(RoomEvent.ConnectionStateChanged, (s) => {
      if (s === ConnectionState.Reconnecting) say('Connection lost. Reconnecting…', 6000);
      else if (s === ConnectionState.Connected) schedule();
    })
    .on(RoomEvent.Reconnected, () => say('Reconnected'))
    .on(RoomEvent.Disconnected, (reason) => {
      if (state.left) return;
      showLeft(reason === DisconnectReason.CLIENT_INITIATED ? 'You left the meeting' : 'You were disconnected');
    });

  async function leave() {
    state.left = true;
    await room.disconnect();
    showLeft('You left the meeting');
  }

  function showLeft(title: string) {
    state.left = true;
    teardown();
    document.getElementById('toasts')?.replaceChildren();
    document.body.className = '';
    document.title = 'realize — meetings and chat';
    app.replaceChildren(h(`<div class="left-screen">
      <header class="topbar"><a class="brand" href="${BASE}"><i class="mark" aria-hidden="true"></i><span class="name"><b>realize</b><small class="powered">powered by <img src="${BASE}brand/realizegreen-wordmark.png" alt="RealizeGreen" width="107" height="10"></small></span></a></header>
      <main>
        <h1>${esc(title)}</h1>
        <div class="row">
          <button class="btn btn-outline" data-rejoin>Rejoin</button>
          <button class="btn btn-primary" data-home>Return to home</button>
        </div>
        ${state.lines.length ? `<button class="btn btn-text" data-dl>${icon('download', 18)}Download transcript</button>` : ''}
      </main></div>`));
    app.querySelector('[data-rejoin]')!.addEventListener('click', () => go(`/${o.code}`, true));
    app.querySelector('[data-home]')!.addEventListener('click', () => go('/', true));
    app.querySelector('.brand')!.addEventListener('click', (e) => { e.preventDefault(); go('/', true); });
    app.querySelector('[data-dl]')?.addEventListener('click', download);
  }

  function teardown() {
    cards.stop();
    ro.disconnect();
    clearInterval(capTimer);
    clearInterval(clockTimer);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('click', onDocClick);
    audioEls.forEach((el) => el.remove());
    o.media.audio?.stop();
    o.media.video?.stop();
    room.localParticipant.trackPublications.forEach((p) => p.track?.stop());
  }

  // ---------- connect ----------
  (async () => {
    try {
      await room.connect(lkUrl(), o.token);
      // publish the current state, not fixed values: someone may have pressed CC while we were connecting
      await room.localParticipant.setAttributes(myAttributes()).catch(() => {});
      if (o.media.audio) {
        await room.localParticipant.publishTrack(o.media.audio, { source: Track.Source.Microphone });
        if (!o.media.micOn) await o.media.audio.mute();
      }
      if (o.media.video && o.media.camOn) await room.localParticipant.publishTrack(o.media.video, { source: Track.Source.Camera, simulcast: true });
      if (o.media.speaker) await room.switchActiveDevice('audiooutput', o.media.speaker).catch(() => {});
      $('[data-audio-notice]').hidden = room.canPlaybackAudio;
      // a transcript already running in this room: show it right away
      if (state.ccOn || state.ctxOn) {
        // captions (or context cards) were turned on before joining
        api.startCaptions(o.token).catch(() => say("Captions couldn't start. Try again in a moment."));
        toast(transcribing() ? 'Captions are on in this call. Speech is being transcribed.' : `${state.ccOn ? 'Captions' : 'Context cards'} on. Everyone in the call can see that speech is being transcribed.`, 5000);
      } else if (transcribing()) toast('Captions are on in this call. Speech is being transcribed.', 6000);
      render();
    } catch {
      state.left = true;
      teardown();
      document.body.className = '';
      app.replaceChildren(h(`<div class="left-screen"><main>
        <h1>Couldn't connect to the call</h1>
        <p style="color:var(--ink-2);margin:0">Check your connection, then try again.</p>
        <div class="row"><button class="btn btn-primary" data-retry>Try again</button><button class="btn btn-outline" data-home>Return to home</button></div>
      </main></div>`));
      app.querySelector('[data-retry]')!.addEventListener('click', () => go(`/${o.code}`, true));
      app.querySelector('[data-home]')!.addEventListener('click', () => go('/', true));
    }
  })();
  render();

  return () => {
    if (!state.left) { state.left = true; void room.disconnect(); teardown(); }
  };
}
