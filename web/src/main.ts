import './styles.css';
import { renderGlossary } from './glossary';
import { renderHome } from './home';
import { api } from './api';
import { startClock, topbar } from './chrome';
import { renderPrejoin } from './prejoin';
import { BASE, esc, h, parseRoomInput } from './util';

let cleanup: (() => void) | null = null;
let routeSeq = 0;

/** A code nobody made in the SokkerPRO admin (or one that was removed): no room opens for it. */
function renderMissing(app: HTMLElement, code: string): () => void {
  document.title = 'Meeting not found · realize';
  const page = h(`<div class="night left-screen">${topbar()}<main>
    <h1>This meeting doesn't exist</h1>
    <p>There's no meeting with the code <b>${esc(code)}</b>, or it was removed. Ask whoever invited you for a new link.</p>
    <div class="row"><button class="btn btn-primary" data-home>Return to home</button></div>
  </main></div>`);
  app.append(page);
  page.querySelector('[data-home]')!.addEventListener('click', () => go('/', true));
  return startClock(page);
}

/** path is app-relative: "/" for home, "/<code>" for a room. */
export function go(path: string, replace = false): void {
  const full = BASE + path.replace(/^\/+/, '');
  if (replace) history.replaceState(null, '', full);
  else history.pushState(null, '', full);
  // pages swap inside a view transition where the browser has one, so a space's cover carries over
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(route);
  else route();
}

function route(): void {
  routeSeq++;
  cleanup?.();
  cleanup = null;
  const app = document.getElementById('app')!;
  app.replaceChildren();
  document.body.className = '';
  const rel = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : '';
  const seg = rel.replace(/^\/+|\/+$/g, '');
  if (seg === 'glossary') { cleanup = renderGlossary(app); return; }
  const code = parseRoomInput(seg);
  if (!rel || !code) {
    if (location.pathname !== BASE) history.replaceState(null, '', BASE);
    cleanup = renderHome(app);
  } else {
    // ask first, so an unknown code never turns the camera on; a network error falls through to the pre-join screen
    const seq = ++routeSeq;
    void api.room(code).then((r) => r.exists !== false, () => true).then((ok) => {
      if (seq !== routeSeq) return;
      cleanup = ok ? renderPrejoin(app, code) : renderMissing(app, code);
    });
  }
}

window.addEventListener('popstate', route);
// links between the app's own pages (data-nav="/glossary") change the page without a reload
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-nav]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  go(a.dataset.nav!);
});
route();
