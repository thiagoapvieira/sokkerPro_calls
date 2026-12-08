import { BASE, esc } from './util';
import { icon } from './icons';

export function topbar(): string {
  return `
  <header class="topbar">
    <a class="brand" href="${BASE}" aria-label="realize home"><i class="mark" aria-hidden="true"></i><span class="name"><b>realize</b><small class="powered">powered by <img src="${BASE}brand/realizegreen-wordmark.png" alt="RealizeGreen" width="107" height="10"></small></span></a>
    <div class="top-right">
      <time data-clock></time>
      <a class="btn btn-text toplink" href="${BASE}glossary" data-nav="/glossary" aria-label="Glossary" title="Glossary">${icon('book', 18)}<span class="lbl">Glossary</span></a>
      <form method="post" action="${BASE}logout"><button class="btn btn-text signout" type="submit" aria-label="Sign out" title="Sign out">${icon('logout', 18)}<span class="lbl">Sign out</span></button></form>
    </div>
  </header>`;
}

export function startClock(root: HTMLElement): () => void {
  const el = root.querySelector<HTMLElement>('[data-clock]');
  const tick = () => {
    if (!el) return;
    const d = new Date();
    el.textContent = `${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`;
  };
  tick();
  const id = setInterval(tick, 15_000);
  return () => clearInterval(id);
}

export const peopleLine = (people: string[]): string => {
  const n = people.length;
  if (!n) return 'Empty right now';
  const names = people.slice(0, 2).map(esc).join(', ');
  return n <= 2 ? names : `${names} and ${n - 2} more`;
};
