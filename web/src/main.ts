import './styles.css';
import { renderGlossary } from './glossary';
import { renderHome } from './home';
import { renderPrejoin } from './prejoin';
import { BASE, parseRoomInput } from './util';

let cleanup: (() => void) | null = null;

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
    cleanup = renderPrejoin(app, code);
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
