// The captions button on the pre-join screen: turn captions on before joining, and pick whether to read
// them as spoken or translated into your language. A small live demo shows what that looks like in the call.
import { flagImg } from './flags';
import { icon } from './icons';
import { CAPTION_LANGS, esc, h, langName, langNative, store } from './util';

export const SPOKEN = "Let's start with last week's numbers.";
export const SPOKEN_ES = 'Empecemos con los números de la semana pasada.'; // the demo's speaker when you read in English
/** The demo sentence in the languages we can show it in; the others show the translation as soft bars. */
export const SAMPLES: Record<string, string> = {
  en: SPOKEN,
  pt: 'Vamos começar pelos números da semana passada.',
  es: SPOKEN_ES,
  fr: 'Commençons par les chiffres de la semaine dernière.',
  de: 'Fangen wir mit den Zahlen der letzten Woche an.',
  it: 'Iniziamo dai numeri della settimana scorsa.',
  nl: 'Laten we beginnen met de cijfers van vorige week.',
  ja: '先週の数字から始めましょう。',
  zh: '我们先从上周的数据开始。',
  ko: '지난주 수치부터 시작하죠.',
  ru: 'Начнём с цифр за прошлую неделю.',
  uk: 'Почнімо з цифр за минулий тиждень.',
  pl: 'Zacznijmy od liczb z zeszłego tygodnia.',
  tr: 'Geçen haftanın rakamlarıyla başlayalım.',
  sv: 'Vi börjar med förra veckans siffror.',
  da: 'Lad os starte med sidste uges tal.',
  no: 'La oss begynne med tallene fra forrige uke.',
  fi: 'Aloitetaan viime viikon luvuista.',
  ar: 'لنبدأ بأرقام الأسبوع الماضي.',
  he: 'בואו נתחיל עם המספרים של השבוע שעבר.',
  hi: 'चलिए पिछले हफ़्ते के आंकड़ों से शुरू करते हैं।',
  id: 'Mari kita mulai dengan angka minggu lalu.',
  ms: 'Mari kita mulakan dengan angka minggu lepas.',
  vi: 'Hãy bắt đầu với số liệu của tuần trước.',
  cs: 'Začněme čísly z minulého týdne.',
  sk: 'Začnime číslami z minulého týždňa.',
  ro: 'Să începem cu cifrele de săptămâna trecută.',
  hu: 'Kezdjük a múlt heti számokkal.',
  el: 'Ας ξεκινήσουμε με τα νούμερα της περασμένης εβδομάδας.',
  ca: 'Comencem amb les xifres de la setmana passada.',
  hr: 'Krenimo s brojkama od prošlog tjedna.',
  bg: 'Да започнем с цифрите от миналата седмица.',
  fa: 'بیایید با اعداد هفته گذشته شروع کنیم.',
  tl: 'Magsimula tayo sa mga numero noong nakaraang linggo.',
  sw: 'Tuanze na takwimu za wiki iliyopita.',
  af: 'Kom ons begin met verlede week se syfers.',
};

// words to reveal one at a time (languages written without spaces go a few characters at a time)
export const chunks = (s: string) => (/\s/.test(s) ? s.split(/(?<=\s)/) : s.match(/.{1,3}/gu) || [s]);

export function mountCaptionPicker(btn: HTMLButtonElement, host: HTMLElement): () => void {
  const langOpts = [...CAPTION_LANGS].sort((a, b) => langName(a).localeCompare(langName(b)))
    .map((c) => `<option value="${c}">${esc(langName(c))}${langNative(c) && langNative(c) !== langName(c) ? ` — ${esc(langNative(c))}` : ''}</option>`).join('');
  const dlg = h(`<dialog class="settings ccdlg" aria-labelledby="ccdlg-h">
    <header><h2 id="ccdlg-h">Captions</h2><button type="button" class="close" data-x aria-label="Close">${icon('x')}</button></header>
    <div class="body">
      <div class="demo" data-demo aria-hidden="true">
        <div class="demo-stage"><span class="demo-av">M</span><span class="demo-tag">Maya</span><span class="demo-off">Captions off</span></div>
        <div class="demo-cap"><b><i></i>Maya</b><div class="demo-words"><p class="src" dir="auto" data-src></p><p class="tr" dir="auto" data-tr></p></div></div>
      </div>
      <label class="switch-row"><span><b>Show captions</b><small>Live text of what people say, under the video. Everyone in the call sees when captions are on.</small></span><input type="checkbox" role="switch" data-on /></label>
      <fieldset class="modes" data-modes>
        <legend>Show them</legend>
        <div class="mode-pair">
        <label class="mode"><input type="radio" name="ccmode" value="spoken" /><span class="mode-ic">${icon('transcript', 20)}</span><span class="mode-tx"><b>As spoken</b><small>In the language each person speaks</small></span></label>
        <label class="mode"><input type="radio" name="ccmode" value="translate" /><span class="mode-ic">${icon('language', 20)}</span><span class="mode-tx"><b>Translated for me</b><small>What was said on top, your language under it</small></span></label>
        </div>
        <label class="sel lang" data-langrow>Translate into<span class="lang-field"><span class="lang-flag" data-flag></span><select data-lang>${langOpts}</select></span></label>
      </fieldset>
      <p class="ccnote">Translation is only on your screen. Others see captions the way they chose.</p>
    </div>
    <footer><button type="button" class="btn btn-primary" data-done>Done</button></footer>
  </dialog>`) as HTMLDialogElement;
  host.append(dlg);
  const on = dlg.querySelector<HTMLInputElement>('[data-on]')!;
  const modes = dlg.querySelector<HTMLFieldSetElement>('[data-modes]')!;
  const langRow = dlg.querySelector<HTMLElement>('[data-langrow]')!;
  const lang = dlg.querySelector<HTMLSelectElement>('[data-lang]')!;
  const flag = dlg.querySelector<HTMLElement>('[data-flag]')!;
  const demo = dlg.querySelector<HTMLElement>('[data-demo]')!;
  const srcEl = dlg.querySelector<HTMLElement>('[data-src]')!;
  const trEl = dlg.querySelector<HTMLElement>('[data-tr]')!;
  const radio = (v: string) => dlg.querySelector<HTMLInputElement>(`input[name=ccmode][value=${v}]`)!;

  on.checked = store.captionsOn;
  radio(store.translate ? 'translate' : 'spoken').checked = true;
  lang.value = store.captionLang;

  function paint() {
    const translate = radio('translate').checked;
    modes.disabled = !on.checked;
    langRow.hidden = !translate;
    flag.innerHTML = flagImg(lang.value);
    demo.classList.toggle('off', !on.checked);
    demo.classList.toggle('pair', translate);
    btn.classList.toggle('on', on.checked);
    const what = !on.checked ? 'off' : translate ? `on, translated into ${langName(lang.value)}` : 'on, as spoken';
    btn.setAttribute('aria-label', `Captions: ${what}`);
    btn.dataset.tip = `Captions ${what.replace(/^on, /, 'on · ')}`;
    btn.innerHTML = `${icon(on.checked ? 'cc' : 'ccOff', 24)}${on.checked && translate ? flagImg(lang.value, 'mini-flag') : ''}`;
  }

  // ---------- the demo: Maya's words come in as she speaks; translated, her words sit on top and yours land under them ----------
  let timers: number[] = [];
  const later = (ms: number, f: () => void) => { timers.push(window.setTimeout(f, ms)); };
  const stopDemo = () => { timers.forEach(clearTimeout); timers = []; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function playDemo() {
    stopDemo();
    demo.classList.remove('talking');
    if (!on.checked) { srcEl.textContent = ''; trEl.textContent = ''; return; }
    const translate = radio('translate').checked;
    const target = lang.value;
    const said = translate && target === 'en' ? SPOKEN_ES : SPOKEN;
    const sample = SAMPLES[target];
    const trHtml = !translate ? '' : sample ? esc(sample) : '<span class="skel" style="width:70%"></span><span class="skel" style="width:34%"></span>';
    const top = translate ? srcEl : trEl;
    srcEl.hidden = !translate;
    trEl.lang = translate ? target : '';
    if (still()) { top.textContent = said; if (translate) trEl.innerHTML = trHtml; return; }
    const words = chunks(said);
    top.textContent = '';
    trEl.classList.remove('in');
    if (translate) trEl.innerHTML = '<span class="dots"></span>';
    demo.classList.add('talking');
    words.forEach((w, i) => later(420 + i * 170, () => { top.textContent += w; }));
    const typed = 420 + words.length * 170;
    later(typed, () => demo.classList.remove('talking'));
    if (translate) later(typed + 650, () => { trEl.innerHTML = trHtml; trEl.classList.add('in'); });
    later(typed + (translate ? 3800 : 2800), playDemo);
  }

  // ---------- open and close ----------
  function open() {
    paint();
    dlg.showModal();
    btn.setAttribute('aria-expanded', 'true');
    playDemo();
    on.focus();
  }
  dlg.addEventListener('close', () => { stopDemo(); btn.setAttribute('aria-expanded', 'false'); btn.focus(); });
  btn.addEventListener('click', open);
  dlg.querySelector('[data-x]')!.addEventListener('click', () => dlg.close());
  dlg.querySelector('[data-done]')!.addEventListener('click', () => dlg.close());
  // a click on the dimmed backdrop (the dialog box itself, outside its content) closes it
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  on.addEventListener('change', () => { store.captionsOn = on.checked; paint(); playDemo(); });
  modes.addEventListener('change', (e) => {
    if ((e.target as HTMLElement).matches('[data-lang]')) store.captionLang = lang.value;
    else store.translate = radio('translate').checked;
    paint();
    playDemo();
  });

  paint();
  return () => { stopDemo(); dlg.remove(); };
}
