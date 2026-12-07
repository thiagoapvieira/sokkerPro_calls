// The glossary: the team's own words (products, plans, partners, jargon). When someone says one in a call,
// people with context cards on get this explanation instead of a guess from Wikipedia.
import { api, type CtxCard, type Glossary, type GlossaryEntry } from './api';
import { startClock, topbar } from './chrome';
import { cardEl } from './ctxcard';
import { icon } from './icons';
import { go } from './main';
import { CAPTION_LANGS, defaultCaptionLang, esc, h, langName, langNative, toast } from './util';

export function renderGlossary(app: HTMLElement): () => void {
  document.title = 'Glossary · realize';
  const langOptions = (sel: string) => [...CAPTION_LANGS].sort((a, b) => langName(a).localeCompare(langName(b), 'en'))
    .map((c) => { const n = langNative(c); return `<option value="${c}" ${c === sel ? 'selected' : ''}>${esc(langName(c))}${n ? ` · ${esc(n)}` : ''}</option>`; }).join('');
  const myLang = defaultCaptionLang() || 'en';
  const page = h(`<div class="night">${topbar()}
  <main class="gloss">
    <header class="gl-head">
      <h1>Glossary</h1>
      <p class="lede">Your own words: products, plans, partners, internal jargon. When someone says one in a call, whoever has context cards on sees your explanation.</p>
    </header>
    <div class="gl-grid">
      <section class="gl-panel" aria-labelledby="gl-add-h">
        <form class="gl-about" data-about novalidate>
          <label class="gl-lbl" for="gl-about">About your company</label>
          <div class="gl-row">
            <input class="gl-in" id="gl-about" name="about" maxlength="400" autocomplete="off" placeholder="e.g. sports betting data and live scores" />
            <button class="btn btn-outline gl-save-about" type="submit" disabled>Save</button>
          </div>
          <p class="hint">A line about what you do helps cards pick the right meaning of a word: the betting company, not the village with the same name.</p>
        </form>
        <hr class="gl-hr" />
        <h2 id="gl-add-h" data-form-h>Add a term</h2>
        <form class="gl-form" data-term novalidate>
          <div class="gl-two">
            <label class="gl-lbl"><span>Term</span><input class="gl-in" name="term" maxlength="60" required autocomplete="off" placeholder="e.g. SokkerPRO" /></label>
            <label class="gl-lbl"><span>Label <span class="opt">· optional</span></span><input class="gl-in" name="kind" maxlength="40" autocomplete="off" placeholder="e.g. Our product" /></label>
          </div>
          <label class="gl-lbl"><span>Also said as <span class="opt">· optional, separated by commas</span></span><input class="gl-in" name="aliases" maxlength="300" autocomplete="off" placeholder="e.g. Sokker, SP" /></label>
          <label class="gl-lbl"><span>What it means</span><textarea class="gl-in" name="text" maxlength="400" rows="3" required placeholder="One or two sentences, as you'd explain it to a new partner"></textarea></label>
          <label class="gl-lbl"><span>Written in</span><select class="gl-in gl-sel" name="lang">${langOptions(myLang)}</select></label>
          <label class="gl-lbl" data-en-wrap><span>In English <span class="opt">· optional, for people who read in another language</span></span><textarea class="gl-in" name="text_en" maxlength="400" rows="2"></textarea></label>
          <p class="error" data-err role="alert" hidden></p>
          <div class="gl-actions">
            <button class="btn btn-primary" type="submit" data-submit>${icon('plus', 18)}Add term</button>
            <button class="btn btn-outline" type="button" data-cancel hidden>Cancel</button>
          </div>
        </form>
        <div class="gl-preview">
          <p class="gl-lbl">Preview in a call</p>
          <div data-preview></div>
        </div>
      </section>
      <section class="gl-panel gl-listp" aria-labelledby="gl-list-h">
        <header class="gl-list-head"><h2 id="gl-list-h">Your terms</h2><span class="gl-n" data-n></span></header>
        <ul class="gl-list" data-list><li class="gl-empty">Loading…</li></ul>
      </section>
    </div>
  </main></div>`);
  app.append(page);
  const stopClock = startClock(page);
  page.querySelector('.brand')!.addEventListener('click', (e) => { e.preventDefault(); go('/'); });

  let data: Glossary = { entries: [], about: '' };
  let editing: string | null = null; // the term being edited, as saved

  // ---------- about the company ----------
  const aboutForm = page.querySelector<HTMLFormElement>('[data-about]')!;
  const aboutIn = aboutForm.elements.namedItem('about') as HTMLInputElement;
  const aboutBtn = aboutForm.querySelector<HTMLButtonElement>('button')!;
  aboutIn.addEventListener('input', () => { aboutBtn.disabled = aboutIn.value.trim() === data.about; });
  aboutForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { data = await api.saveAbout(aboutIn.value.trim()); aboutBtn.disabled = true; toast('Saved'); } catch { toast("Couldn't save. Try again."); }
  });

  // ---------- add or edit a term ----------
  const form = page.querySelector<HTMLFormElement>('[data-term]')!;
  const f = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
  const err = form.querySelector<HTMLElement>('[data-err]')!;
  const enWrap = form.querySelector<HTMLElement>('[data-en-wrap]')!;
  const preview = page.querySelector<HTMLElement>('[data-preview]')!;
  const paintForm = () => {
    enWrap.hidden = f('lang').value === 'en';
    const card: CtxCard = {
      key: 'preview', said: '', kind: 'glossary', src: 'glossary', lang: f('lang').value,
      title: f('term').value.trim() || 'Your term', desc: f('kind').value.trim(), text: f('text').value.trim() || 'Your explanation shows here.',
    };
    preview.replaceChildren(cardEl(card, 'Maya', true));
    preview.querySelectorAll('button').forEach((b) => { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); });
  };
  form.addEventListener('input', () => { err.hidden = true; paintForm(); });
  form.addEventListener('change', paintForm);

  function edit(e: GlossaryEntry | null) {
    editing = e?.term ?? null;
    f('term').value = e?.term ?? '';
    f('kind').value = e?.kind ?? '';
    f('aliases').value = e?.aliases.join(', ') ?? '';
    f('text').value = e?.text ?? '';
    f('lang').value = e?.lang ?? myLang;
    f('text_en').value = e?.text_en ?? '';
    page.querySelector('[data-form-h]')!.textContent = e ? `Edit “${e.term}”` : 'Add a term';
    form.querySelector('[data-submit]')!.innerHTML = e ? `${icon('check', 18)}Save changes` : `${icon('plus', 18)}Add term`;
    form.querySelector<HTMLElement>('[data-cancel]')!.hidden = !e;
    err.hidden = true;
    paintForm();
    if (e) { f('term').focus(); form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  form.querySelector('[data-cancel]')!.addEventListener('click', () => edit(null));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const term = f('term').value.trim();
    const text = f('text').value.trim();
    const fail = (msg: string, el: HTMLElement) => { err.textContent = msg; err.hidden = false; el.focus(); };
    if (term.length < 2) return fail('Write the term, at least 2 letters.', f('term'));
    if (text.length < 3) return fail('Write what it means.', f('text'));
    const clash = data.entries.find((x) => x.term.toLowerCase() === term.toLowerCase() && x.term !== editing);
    if (clash) return fail(`“${clash.term}” is already in the glossary. Edit that one instead.`, f('term'));
    try {
      data = await api.saveTerm({ term, text, kind: f('kind').value.trim(), aliases: f('aliases').value.split(',').map((a) => a.trim()).filter(Boolean),
        lang: f('lang').value, text_en: f('lang').value === 'en' ? '' : f('text_en').value.trim(), ...(editing ? { was: editing } : {}) });
      toast(editing ? 'Term saved' : `“${term}” added`);
      edit(null);
      paintList(term);
    } catch (x) {
      fail((x as Error).message === 'glossary_full' ? 'The glossary is full (500 terms). Remove some first.' : "Couldn't save. Try again.", f('term'));
    }
  });

  // ---------- the list ----------
  const list = page.querySelector<HTMLElement>('[data-list]')!;
  function paintList(flash?: string) {
    page.querySelector('[data-n]')!.textContent = data.entries.length ? String(data.entries.length) : '';
    if (!data.entries.length) {
      list.innerHTML = '<li class="gl-empty"><b>No terms yet</b>Add the words your team uses that a partner might not know: product names, plans, internal jargon.</li>';
      return;
    }
    list.innerHTML = data.entries.map((e) => `<li class="gl-item${flash && e.term === flash ? ' flash' : ''}" data-term="${esc(e.term)}">
      <div class="gl-body">
        <p class="gl-term"><b>${esc(e.term)}</b>${e.kind ? `<span class="gl-kind">${esc(e.kind)}</span>` : ''}</p>
        <p class="gl-text" lang="${esc(e.lang)}">${esc(e.text)}</p>
        ${e.aliases.length ? `<p class="gl-also">Also: ${e.aliases.map(esc).join(', ')}</p>` : ''}
      </div>
      <div class="gl-acts">
        <button class="gl-ib tip" data-edit aria-label="Edit ${esc(e.term)}" data-tip="Edit">${icon('edit', 18)}</button>
        <button class="gl-ib tip" data-del aria-label="Delete ${esc(e.term)}" data-tip="Delete">${icon('trash', 18)}</button>
      </div>
    </li>`).join('');
  }
  list.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const term = t.closest<HTMLElement>('[data-term]')?.dataset.term;
    const entry = data.entries.find((x) => x.term === term);
    if (!entry) return;
    if (t.closest('[data-edit]')) edit(entry);
    else if (t.closest('[data-del]')) {
      const b = t.closest<HTMLButtonElement>('[data-del]')!;
      // ask once: the first click arms the button for a few seconds
      if (!b.classList.contains('armed')) {
        b.classList.add('armed');
        b.innerHTML = 'Delete?';
        b.setAttribute('aria-label', `Click again to delete ${entry.term}`);
        setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.innerHTML = icon('trash', 18); b.setAttribute('aria-label', `Delete ${entry.term}`); } }, 3500);
        return;
      }
      try {
        data = await api.deleteTerm(entry.term);
        if (editing === entry.term) edit(null);
        paintList();
        toast(`“${entry.term}” removed`);
      } catch { toast("Couldn't delete. Try again."); }
    }
  });

  (async () => {
    try {
      data = await api.glossary();
      aboutIn.value = data.about;
      paintList();
    } catch { list.innerHTML = '<li class="gl-empty">Couldn\'t load the glossary. Reload the page to try again.</li>'; }
  })();
  edit(null);

  return () => { stopClock(); };
}
