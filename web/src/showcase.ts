// The home page's feature showcase, in the green plate where the spaces list used to be: three short
// scenes that play in turn — live captions with translation, screen sharing, and chat that lands on
// every screen at once. Each scene is drawn from a clock (render(t)), so pausing, holding the last
// frame and the still version for reduced motion all come from the same code.
import { chunks, SAMPLES, SPOKEN_ES } from './ccpicker';
import { flagImg } from './flags';
import { icon, type IconName } from './icons';
import { clock, esc, h, langName, langNative } from './util';

type Scene = {
  tab: string; ic: IconName; title: string; desc: string; dur: number;
  el: HTMLElement; reset(): void; render(t: number): void; dispose?(): void;
};

const MAYA = '#ff7aa8';
const LEO = '#6cb4ff';
const ANA = '#c49bff';
const KENJI = '#ff9e64';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; };
const setText = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const pop = (el: HTMLElement) => reduce.matches || el.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
const avatar = (letter: string, color: string, cls = '') => `<span class="avatar ${cls}" style="background:${color}">${letter}</span>`;

/** The name people know a language by, with a capital ('Português', '日本語'). */
function langLabel(code: string): string {
  const n = langNative(code) || langName(code);
  return n.charAt(0).toLocaleUpperCase(code) + n.slice(1);
}

/** Maya speaks Spanish; her words land in Croatian, then Russian, then English (owner's pick 05/12/2026; Croatian first since 07/12). */
const READING = ['hr', 'ru', 'en'];

// ---------- 1. captions: Maya's words come in as she speaks, then land in the reader's language ----------
function captionsScene(): Scene {
  const el = h(`<div class="sc-scene sc-cap">
    <div class="sc-tile" data-tile style="--pc:${MAYA}">${avatar('M', MAYA)}<span class="sc-name">Maya</span>
      <span class="sc-reading" data-reading><small>Reading in</small><span data-flag></span><b data-lname></b></span><i class="ring"></i></div>
    <div class="demo-cap"><b><i></i>Maya</b><div class="demo-words"><p class="src" data-src></p><p class="tr" dir="auto" data-tr></p></div></div>
  </div>`);
  const tile = el.querySelector<HTMLElement>('[data-tile]')!;
  const reading = el.querySelector<HTMLElement>('[data-reading]')!;
  const src = el.querySelector<HTMLElement>('[data-src]')!;
  const tr = el.querySelector<HTMLElement>('[data-tr]')!;
  const langs = READING;
  const words = chunks(SPOKEN_ES);
  const T0 = 500, STEP = 180;
  const typed = T0 + words.length * STEP;
  const switches = [typed + 600, 5600, 7400]; // when each language takes over
  let shown = NaN; // -2 nothing yet, -1 waiting for the translation, 0.. the language on screen
  let chip = -1;
  const showLang = (i: number) => {
    const l = langs[i];
    reading.querySelector('[data-flag]')!.innerHTML = flagImg(l);
    const name = reading.querySelector<HTMLElement>('[data-lname]')!;
    name.textContent = langLabel(l);
    name.lang = l;
  };
  return {
    tab: 'Captions', ic: 'cc', dur: 9600, el,
    title: 'Live captions, in your language',
    desc: 'Words show up as people speak. Turn on translation and read everyone in your own language.',
    reset() { shown = NaN; },
    render(t) {
      const n = t < T0 ? 0 : Math.min(words.length, Math.floor((t - T0) / STEP) + 1);
      setText(src, words.slice(0, n).join(''));
      tile.classList.toggle('speaking', t >= T0 && t < typed);
      const i = switches.filter((s) => t >= s).length - 1;
      const state = i >= 0 ? i : n ? -1 : -2;
      if (state === shown) return;
      shown = state;
      tr.innerHTML = state >= 0 ? esc(SAMPLES[langs[state]]) : state === -1 ? '<span class="dots"></span>' : '';
      tr.lang = state >= 0 ? langs[state] : '';
      if (state >= 0) pop(tr);
      const c = Math.max(0, state);
      if (c !== chip) {
        const first = chip < 0;
        chip = c;
        showLang(c);
        if (!first && c > 0) pop(reading);
      }
    },
  };
}

// ---------- 2. screen sharing: click Share, your screen takes the stage, everyone stays beside it ----------
function shareScene(): Scene {
  const BARS = [0.34, 0.46, 0.41, 0.57, 0.51, 0.78];
  const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const people = [['M', MAYA, 'Maya (You)'], ['L', LEO, 'Leo'], ['A', ANA, 'Ana']] as const;
  const el = h(`<div class="sc-scene sc-share">
    <div class="sc-stage">
      <div class="sc-grid" data-grid>${people.map(([l, c, n]) => `<div class="sc-tile" style="--pc:${c}">${avatar(l, c)}<span class="sc-name">${n}</span></div>`).join('')}</div>
      <div class="sc-shared" data-shared>
        <div class="sc-screen">
          <div class="sc-slide"><b>Sign-ups by month</b>
            <div class="sc-bars">${BARS.map((v, i) => `<span class="sc-col" data-col style="--v:${v}"><i class="sc-b" data-b></i><small>${MONTHS[i]}</small>${i === BARS.length - 1 ? '<span class="sc-hover" data-hover>+53%</span>' : ''}</span>`).join('')}</div>
          </div>
          <span class="sc-pill">${icon('share', 13)}You're presenting</span>
        </div>
        <div class="sc-strip">${people.map(([l, c]) => `<div class="sc-tile" style="--pc:${c}">${avatar(l, c)}</div>`).join('')}</div>
      </div>
    </div>
    <div class="sc-ctrls"><span>${icon('mic', 15)}</span><span>${icon('cam', 15)}</span><span data-sharebtn>${icon('share', 15)}</span><span class="red">${icon('leave', 15)}</span></div>
    <span class="sc-cursor" data-cursor>${icon('pointer', 22)}</span>
  </div>`);
  const shareBtn = el.querySelector<HTMLElement>('[data-sharebtn]')!;
  const cursor = el.querySelector<HTMLElement>('[data-cursor]')!;
  const bars = Array.from(el.querySelectorAll<HTMLElement>('[data-b]'));
  const cols = Array.from(el.querySelectorAll<HTMLElement>('[data-col]'));
  const hover = el.querySelector<HTMLElement>('[data-hover]')!;
  const CLICK = 1500, SHARE = 1750, GROW = 2300, MOVE = [3900, 5100] as const, HOVER = 5200;
  // where the cursor goes, measured from the layout (and again whenever the plate changes size)
  let at: { start: [number, number]; btn: [number, number]; bar: [number, number] } | null = null;
  const measure = () => {
    const box = el.getBoundingClientRect();
    if (!box.width) return null;
    const b = shareBtn.getBoundingClientRect();
    const c = cols[cols.length - 1].getBoundingClientRect();
    const barTop = c.bottom - 16 - (c.height - 16) * BARS[BARS.length - 1];
    return {
      start: [box.width * 0.72, box.height * 0.62] as [number, number],
      btn: [b.left - box.left + b.width * 0.55, b.top - box.top + b.height * 0.6] as [number, number],
      bar: [c.left - box.left + c.width * 0.5, barTop - box.top + 10] as [number, number],
    };
  };
  const ro = new ResizeObserver(() => { at = null; });
  ro.observe(el);
  const lerp = (a: [number, number], b: [number, number], k: number) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  return {
    tab: 'Screen share', ic: 'share', dur: 9000, el,
    title: 'Share your screen',
    desc: 'Show a tab, a window or your whole screen. Everyone else stays in view beside it.',
    reset() { at = null; },
    dispose() { ro.disconnect(); },
    render(t) {
      at ??= measure();
      const sharing = t >= SHARE;
      el.classList.toggle('sharing', sharing);
      shareBtn.classList.toggle('on', t >= CLICK);
      bars.forEach((b, i) => b.style.setProperty('--k', String(easeOut((t - GROW - i * 120) / 520))));
      const hot = t >= HOVER;
      cols[cols.length - 1].classList.toggle('hot', hot);
      hover.classList.toggle('on', hot);
      if (!at) return;
      const p = t < CLICK ? lerp(at.start, at.btn, easeInOut((t - 300) / 1000))
        : t < MOVE[0] ? at.btn
        : lerp(at.btn, at.bar, easeInOut((t - MOVE[0]) / (MOVE[1] - MOVE[0])));
      const press = t >= CLICK - 80 && t < CLICK + 140 ? 0.82 : 1;
      // the pointer's tip sits about 4px into the icon
      cursor.style.transform = `translate(${(p[0] - 4).toFixed(1)}px, ${(p[1] - 4).toFixed(1)}px) scale(${press})`;
    },
  };
}

// ---------- 3. chat: a message sent in São Paulo shows up in Tokyo in the same moment ----------
function chatScene(): Scene {
  const MSGS = [
    { from: 0, text: 'Sending the deck now', type: 300, send: 1700 },
    { from: 1, text: 'Got it, opening it', type: 2700, send: 3900 },
    { from: 0, text: 'Start on page 4', type: 4900, send: 5900 },
  ];
  const who = [['M', MAYA, 'Maya', 'São Paulo'], ['K', KENJI, 'Kenji', 'Tokyo']] as const;
  const now = esc(clock());
  const pane = (me: number) => `<div class="sc-pane">
    <header>${avatar(who[me][0], who[me][1])}<b>${who[me][2]}</b><small>${who[me][3]}</small></header>
    <div class="sc-msgs">${MSGS.map((m) => `<div class="sc-msg" data-m hidden>${avatar(who[m.from][0], who[m.from][1])}<div><p class="hd"><b style="color:${who[m.from][1]}">${m.from === me ? 'You' : who[m.from][2]}</b><time>${now}</time></p><p>${esc(m.text)}</p></div></div>`).join('')}</div>
    <div class="sc-compose"><span class="ph" data-ph>Send a message</span><span data-typed></span><i class="caret" data-caret></i>${icon('send', 14)}</div>
  </div>`;
  const el = h(`<div class="sc-scene sc-chat">${pane(0)}${pane(1)}</div>`);
  const panes = Array.from(el.querySelectorAll<HTMLElement>('.sc-pane'));
  const rows = panes.map((p) => Array.from(p.querySelectorAll<HTMLElement>('[data-m]')));
  const typed = panes.map((p) => p.querySelector<HTMLElement>('[data-typed]')!);
  const ph = panes.map((p) => p.querySelector<HTMLElement>('[data-ph]')!);
  const caret = panes.map((p) => p.querySelector<HTMLElement>('[data-caret]')!);
  const CHAR = 55;
  return {
    tab: 'Chat', ic: 'chat', dur: 9000, el,
    title: 'Chat with no delay',
    desc: 'Messages land on everyone’s screen the moment you hit send.',
    reset() {},
    render(t) {
      const draft = ['', ''];
      MSGS.forEach((m, i) => {
        if (t >= m.type && t < m.send) draft[m.from] = m.text.slice(0, Math.min(m.text.length, Math.floor((t - m.type) / CHAR) + 1));
        const sent = t >= m.send;
        for (const r of rows) {
          const row = r[i];
          if (row.hidden === sent) { row.hidden = !sent; if (sent) pop(row); }
          row.classList.toggle('fresh', sent && t < m.send + 1100);
        }
      });
      draft.forEach((d, i) => { setText(typed[i], d); ph[i].hidden = !!d; caret[i].hidden = !d; });
    },
  };
}

export function mountShowcase(host: HTMLElement): () => void {
  const scenes = [captionsScene(), shareScene(), chatScene()];
  const root = h(`<div class="showcase" data-show>
    <h2 class="sr-only" id="sc-h">What you can do in a call</h2>
    <div class="sc-top">
      <div class="sc-tabs" role="tablist" aria-labelledby="sc-h">${scenes.map((s, i) => `<button type="button" role="tab" id="sc-tab-${i}" aria-controls="sc-panel" aria-selected="false" tabindex="-1">${icon(s.ic, 16)}<span>${s.tab}</span><i class="sc-prog"></i></button>`).join('')}</div>
      <button type="button" class="sc-pause tip" data-pause></button>
    </div>
    <div class="sc-panel" id="sc-panel" role="tabpanel" tabindex="0">
      <div class="sc-view" aria-hidden="true"></div>
      <div class="sc-foot"><b data-title></b><p data-desc></p></div>
    </div>
  </div>`);
  host.append(root);
  const view = root.querySelector<HTMLElement>('.sc-view')!;
  const panel = root.querySelector<HTMLElement>('.sc-panel')!;
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role=tab]'));
  const pauseBtn = root.querySelector<HTMLButtonElement>('[data-pause]')!;
  for (const s of scenes) { s.el.hidden = true; view.append(s.el); }

  const still = reduce;
  let cur = 0;
  let t = 0;
  let auto = true; // rotate through the scenes until the person picks one
  let paused = false; // the pause button
  let holding = false; // pointer or keyboard focus on the showcase: finish the scene, then wait
  let onScreen = true;
  let raf = 0;
  let last = 0;

  function show(i: number) {
    cur = (i + scenes.length) % scenes.length;
    t = 0;
    scenes.forEach((s, k) => {
      s.el.hidden = k !== cur;
      tabs[k].setAttribute('aria-selected', String(k === cur));
      tabs[k].tabIndex = k === cur ? 0 : -1;
      tabs[k].style.setProperty('--p', '0');
    });
    panel.setAttribute('aria-labelledby', `sc-tab-${cur}`);
    root.querySelector('[data-title]')!.textContent = scenes[cur].title;
    root.querySelector('[data-desc]')!.textContent = scenes[cur].desc;
    restart();
  }
  /** Back to the scene's first frame at once: no transition from wherever it last stopped. */
  function restart() {
    scenes[cur].reset();
    view.classList.add('snap');
    paint();
    void view.offsetWidth;
    view.classList.remove('snap');
  }
  function paint() {
    const s = scenes[cur];
    s.render(still.matches ? s.dur : t);
    tabs[cur].style.setProperty('--p', (t / s.dur).toFixed(4));
  }
  const running = () => !paused && onScreen && !document.hidden && !still.matches;
  function tick(now: number) {
    raf = 0;
    if (!running()) return;
    t += Math.min(64, now - last);
    last = now;
    const s = scenes[cur];
    if (t >= s.dur) {
      if (!auto) { t = 0; restart(); } // a scene they picked plays again
      else if (holding) t = s.dur; // they're looking: keep the last frame
      else { show(cur + 1); }
    }
    paint();
    raf = requestAnimationFrame(tick);
  }
  function kick() {
    if (raf || !running()) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function paintPause() {
    root.classList.toggle('paused', paused);
    root.classList.toggle('manual', !auto);
    root.classList.toggle('still', still.matches);
    pauseBtn.hidden = still.matches;
    pauseBtn.innerHTML = icon(paused ? 'play' : 'pause', 16);
    pauseBtn.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation');
    pauseBtn.dataset.tip = paused ? 'Play' : 'Pause';
  }

  // ---------- controls ----------
  tabs.forEach((tab, i) => tab.addEventListener('click', () => { auto = false; paintPause(); show(i); kick(); }));
  root.querySelector('[role=tablist]')!.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    const to = k === 'ArrowRight' ? cur + 1 : k === 'ArrowLeft' ? cur - 1 : k === 'Home' ? 0 : k === 'End' ? scenes.length - 1 : null;
    if (to == null) return;
    e.preventDefault();
    auto = false;
    paintPause();
    show(to);
    tabs[cur].focus();
    kick();
  });
  pauseBtn.addEventListener('click', () => { paused = !paused; paintPause(); kick(); });
  const hold = (on: boolean) => {
    holding = on;
    // coming back after the last frame: give the scene a moment before moving on
    if (!on && t >= scenes[cur].dur) t = scenes[cur].dur - 900;
  };
  root.addEventListener('pointerenter', () => hold(true));
  root.addEventListener('pointerleave', () => hold(root.contains(document.activeElement)));
  root.addEventListener('focusin', () => hold(true));
  root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget as Node)) hold(root.matches(':hover')); });

  // stop drawing when nobody can see it
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; kick(); });
  io.observe(root);
  const onVis = () => kick();
  document.addEventListener('visibilitychange', onVis);
  const onMotion = () => { paintPause(); paint(); kick(); };
  still.addEventListener('change', onMotion);

  paintPause();
  show(0);
  kick();
  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    scenes.forEach((s) => s.dispose?.());
    document.removeEventListener('visibilitychange', onVis);
    still.removeEventListener('change', onMotion);
  };
}
