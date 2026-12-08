import { api, type Space } from './api';
import { peopleLine, startClock, topbar } from './chrome';
import { icon } from './icons';
import { go } from './main';
import { mountShowcase } from './showcase';
import { BASE, coverHue, coverLetter, esc, h, parseRoomInput, setLastCover } from './util';

/** The spaces list is off the home page for now (owner's call, 05/12/2026): the plate shows the feature
 *  showcase instead. Space pages still open from their links. Set to true to bring the list back. */
const SHOW_SPACES = false;

export function renderHome(app: HTMLElement): () => void {
  // a few stars that twinkle, kept to the edges of the page so they never sit behind the headline
  const stars = [[7, 13, 'plus', 6, 0], [24, 5, '', 4.2, 1.1], [46, 8, 'plus', 7, 2.4], [60, 3, '', 3.6, 0.6], [93, 11, '', 5.2, 1.8], [97, 52, 'plus', 6.4, 3.1], [3, 74, '', 4.8, 2.2], [31, 91, 'plus', 7.5, 0.3], [52, 84, '', 3.9, 1.4], [71, 95, '', 5.6, 2.9], [88, 88, 'plus', 6.8, 1]] as const;
  const twinkle = stars.map(([x, y, k, d, w]) => `<i class="${k}" style="--x:${x}%;--y:${y}%;--d:${d}s;--w:-${w}s;--s:${k ? 22 : 4}px"></i>`).join('');
  const page = h(`<div class="night live-sky"><div class="twinkle" aria-hidden="true">${twinkle}</div>${topbar()}
  <main class="home">
    <section class="hero">
      <p class="kicker">${icon('lock', 14)}<span>RealizeGreen · Internal</span></p>
      <h1>Where the RealizeGreen team meets</h1>
      <p class="lede">${SHOW_SPACES
        ? 'Our internal platform for calls and chat. Start a meeting from a link, or drop into a space your group keeps coming back to. Turn on live captions when you need them.'
        : 'Our internal platform for calls and chat. Join a meeting with the link or code you were sent, and turn on live captions in your own language when you need them.'}</p>
      <div class="actions">
        <div class="join-wrap">
          <form class="join" novalidate>
            <label class="field">${icon('keyboard')}<span class="sr-only">Meeting code or link</span><input name="code" placeholder="Enter the code or link you got" autocomplete="off" spellcheck="false" aria-describedby="join-err" /></label>
            <button class="btn" type="submit" disabled>Join</button>
          </form>
          <p class="error" id="join-err" data-join-error role="alert" hidden></p>
        </div>
      </div>
      <p class="note">${icon('cc', 18)}<span>Captions are off until someone in the call turns them on. Everyone sees when speech is being transcribed, and anyone can keep their own voice out of it.</span></p>
    </section>
    <section class="plate" aria-labelledby="${SHOW_SPACES ? 'spaces-h' : 'sc-h'}"></section>
  </main></div>`);
  app.append(page);
  const stopClock = startClock(page);

  // ---------- start or join a meeting ----------
  const joinForm = page.querySelector<HTMLFormElement>('form.join')!;
  const codeInput = joinForm.elements.namedItem('code') as HTMLInputElement;
  const joinBtn = joinForm.querySelector<HTMLButtonElement>('button')!;
  const joinErr = page.querySelector<HTMLElement>('[data-join-error]')!;
  codeInput.addEventListener('input', () => {
    joinBtn.disabled = !codeInput.value.trim();
    joinErr.hidden = true;
    codeInput.closest('.field')!.classList.remove('invalid');
    codeInput.removeAttribute('aria-invalid');
  });
  const showJoinErr = (text: string) => {
    joinErr.textContent = text;
    joinErr.hidden = false;
    codeInput.closest('.field')!.classList.add('invalid');
    codeInput.setAttribute('aria-invalid', 'true');
  };
  // meetings are made in the SokkerPRO admin only: check the code exists before leaving the page
  joinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = parseRoomInput(codeInput.value);
    if (!code) return showJoinErr("That code doesn't look right. Codes look like abc‑defg‑hij.");
    joinBtn.disabled = true;
    const exists = await api.room(code).then((r) => r.exists !== false, () => true);
    joinBtn.disabled = false;
    if (!exists) return showJoinErr("There's no meeting with that code. Check it, or ask for a new link.");
    go(`/${code}`);
  });

  const plate = page.querySelector<HTMLElement>('.plate')!;
  const stopPlate = SHOW_SPACES ? mountSpaces(plate) : mountShowcase(plate);
  return () => { stopClock(); stopPlate(); };
}

/** The spaces list (in use first, then quiet) with "Create a space" in its last row. */
function mountSpaces(plate: HTMLElement): () => void {
  const page = plate;
  plate.innerHTML = `<div class="spaces">
        <header><h2 id="spaces-h">${icon('hash', 18)}Spaces</h2><p>Rooms that stay open for your community</p></header>
        <div class="sp-list" data-list>
          <p class="sp-empty" data-empty hidden></p>
          <p class="sp-group" data-g="busy" hidden></p>
          <ul data-busy></ul>
          <p class="sp-group" data-g="quiet" hidden></p>
          <ul data-quiet></ul>
        </div>
        <div class="sp-add">
          <button class="add-open" type="button" data-create><span class="plus">${icon('plus', 24)}</span>Create a space</button>
          <form class="add-form" data-new-space hidden novalidate>
            <b>New space</b>
            <label class="field">${icon('hash', 18)}<span class="sr-only">Space name</span><input name="name" maxlength="40" placeholder="Design lounge" autocomplete="off" aria-describedby="space-err" /></label>
            <p class="error" id="space-err" data-space-err role="alert" hidden>Give the space a name of at least 2 characters.</p>
            <div class="row"><button class="btn btn-primary" type="submit">Create space</button><button class="btn btn-text" type="button" data-cancel>Cancel</button></div>
          </form>
        </div>
      </div>`;

  const list = page.querySelector<HTMLElement>('[data-list]')!;
  const busyUl = page.querySelector<HTMLUListElement>('[data-busy]')!;
  const quietUl = page.querySelector<HTMLUListElement>('[data-quiet]')!;
  const busyH = page.querySelector<HTMLElement>('[data-g="busy"]')!;
  const quietH = page.querySelector<HTMLElement>('[data-g="quiet"]')!;
  const empty = page.querySelector<HTMLElement>('[data-empty]')!;
  const known = new Map<string, Space>();

  const rowHtml = (s: Space) => `<a class="sp" href="${BASE}${esc(s.slug)}" data-slug="${esc(s.slug)}" style="--hue:${coverHue(s.slug)}">
      <span class="ico" aria-hidden="true"><span data-letter>${esc(coverLetter(s.name))}</span><i class="on" data-on hidden></i></span>
      <span class="tx"><b data-name></b><span data-who></span></span>
      <span class="go" data-cta aria-hidden="true"></span>
    </a>`;

  // Redrawn every 10 s: rows are updated in place by slug, so focus and the open form survive.
  function draw(spaces: Space[]) {
    const keep = new Set(spaces.map((s) => s.slug));
    for (const li of Array.from(list.querySelectorAll<HTMLLIElement>('li[data-key]'))) {
      if (!keep.has(li.dataset.key!)) { li.remove(); known.delete(li.dataset.key!); }
    }
    const order = { busy: [] as HTMLLIElement[], quiet: [] as HTMLLIElement[] };
    for (const s of spaces) {
      let li = list.querySelector<HTMLLIElement>(`li[data-key="${CSS.escape(s.slug)}"]`);
      if (!li) li = h(`<li data-key="${esc(s.slug)}">${rowHtml(s)}</li>`) as HTMLLIElement;
      const n = s.people.length;
      const a = li.querySelector<HTMLAnchorElement>('a.sp')!;
      a.classList.toggle('busy', n > 0);
      a.classList.toggle('quiet', !n);
      a.setAttribute('aria-label', `${s.name}, ${n ? `${n} in now: ${s.people.slice(0, 3).join(', ')}${n > 3 ? ' and more' : ''}` : 'empty right now'}`);
      li.querySelector('[data-name]')!.textContent = s.name;
      li.querySelector('[data-letter]')!.textContent = coverLetter(s.name);
      li.querySelector<HTMLElement>('[data-on]')!.hidden = !n;
      li.querySelector('[data-who]')!.innerHTML = n ? `${n} in now · ${peopleLine(s.people)}` : 'Empty right now';
      li.querySelector('[data-cta]')!.textContent = n ? 'Join' : 'Open';
      known.set(s.slug, s);
      order[n ? 'busy' : 'quiet'].push(li);
    }
    for (const [ul, items] of [[busyUl, order.busy], [quietUl, order.quiet]] as const) {
      items.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null); });
    }
    busyH.hidden = !order.busy.length;
    quietH.hidden = !order.quiet.length;
    busyH.textContent = `In use — ${order.busy.length}`;
    quietH.textContent = `Quiet — ${order.quiet.length}`;
    empty.hidden = spaces.length > 0;
    empty.textContent = 'No spaces yet. Create one and share its link with your group.';
  }

  list.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-slug]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    const s = known.get(a.dataset.slug!);
    if (s) setLastCover(s.slug, s.name);
    // the space's icon carries over to the room's page
    a.querySelector<HTMLElement>('.ico')!.style.viewTransitionName = 'space-art';
    go(`/${a.dataset.slug}`);
  });

  // ---------- create a space, in the panel's last row ----------
  const openBtn = page.querySelector<HTMLButtonElement>('[data-create]')!;
  const newForm = page.querySelector<HTMLFormElement>('[data-new-space]')!;
  const nameInput = newForm.elements.namedItem('name') as HTMLInputElement;
  const spaceErr = page.querySelector<HTMLElement>('[data-space-err]')!;
  const setAddOpen = (open: boolean) => {
    openBtn.hidden = open;
    newForm.hidden = !open;
    if (open) nameInput.focus(); else openBtn.focus();
  };
  openBtn.addEventListener('click', () => setAddOpen(true));
  newForm.querySelector('[data-cancel]')!.addEventListener('click', () => setAddOpen(false));
  newForm.addEventListener('keydown', (e) => { if (e.key === 'Escape') setAddOpen(false); });
  newForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    const bad = (msg: string) => { spaceErr.textContent = msg; spaceErr.hidden = false; nameInput.closest('.field')!.classList.add('invalid'); nameInput.setAttribute('aria-invalid', 'true'); nameInput.focus(); };
    if (name.length < 2) { bad('Give the space a name of at least 2 characters.'); return; }
    try {
      const s = await api.createSpace(name);
      setLastCover(s.slug, s.name);
      go(`/${s.slug}`);
    } catch {
      bad("Couldn't create the space. Check your connection and try again.");
    }
  });
  nameInput.addEventListener('input', () => { spaceErr.hidden = true; nameInput.closest('.field')!.classList.remove('invalid'); nameInput.removeAttribute('aria-invalid'); });

  const load = () => api.spaces().then((r) => draw(r.spaces)).catch(() => {
    if (!known.size) { empty.hidden = false; empty.textContent = "Couldn't load spaces. Check your connection."; }
  });
  load();
  const poll = setInterval(load, 10_000);

  return () => clearInterval(poll);
}
