import { createLocalAudioTrack, createLocalVideoTrack, Room, VideoPresets, type LocalAudioTrack, type LocalVideoTrack } from 'livekit-client';
import { api } from './api';
import { startClock, topbar } from './chrome';
import { startCall } from './call';
import { mountCaptionPicker } from './ccpicker';
import { icon } from './icons';
import { coverHue, coverLetter, esc, h, lastCoverFor, roomLink, store } from './util';

export interface Media {
  audio: LocalAudioTrack | null;
  video: LocalVideoTrack | null;
  micOn: boolean;
  camOn: boolean;
  speaker: string;
}

export function renderPrejoin(app: HTMLElement, code: string): () => void {
  const page = h(`<div class="night">${topbar()}
  <main class="prejoin">
    <section class="preview-wrap">
      <div class="frame" data-frame>
      <div class="preview">
        <video playsinline muted autoplay></video>
        <div class="cam-note" data-off>Starting camera…</div>
        <div class="who" data-who></div>
        <div class="meter" aria-hidden="true">${icon('mic', 16)}<span class="bars"><i></i><i></i><i></i></span></div>
        <div class="ctrls">
          <button class="round tip" data-mic aria-label="Turn off microphone" data-tip="Turn off microphone">${icon('mic', 24)}</button>
          <button class="round tip" data-cam aria-label="Turn off camera" data-tip="Turn off camera">${icon('cam', 24)}</button>
          <button type="button" class="round tip cc" data-cc aria-haspopup="dialog" aria-expanded="false" aria-label="Captions" data-tip="Captions">${icon('ccOff', 24)}</button>
        </div>
      </div>
      </div>
      <div class="blocked" data-blocked hidden></div>
      <div class="devices">
        <label class="device">${icon('mic', 18)}<span class="sr-only">Microphone</span><select data-dev="audioinput"></select></label>
        <label class="device">${icon('speaker', 18)}<span class="sr-only">Speaker</span><select data-dev="audiooutput"></select></label>
        <label class="device">${icon('cam', 18)}<span class="sr-only">Camera</span><select data-dev="videoinput"></select></label>
      </div>
    </section>
    <section class="ready">
      <div class="title-row"><span class="sp-ico" data-ico aria-hidden="true" hidden></span><h1 data-title>Ready to join?</h1></div>
      <p class="who-here" data-here></p>
      <form novalidate>
        <div>
          <label class="field">${icon('people', 18)}<span class="sr-only">Your name</span><input name="name" maxlength="40" placeholder="Your name" autocomplete="name" required /></label>
          <p class="error" data-name-err hidden>Enter your name so others know who joined.</p>
        </div>
        <label class="check"><input type="checkbox" name="exclude" /><span>Keep my voice out of captions<small>If someone turns on captions, your speech isn't sent for transcription.</small></span></label>
        <button class="btn btn-primary" type="submit" data-join>Join now</button>
        <p class="error" data-join-err hidden></p>
      </form>
      <p class="code">Code <b>${esc(code)}</b><button class="btn btn-text" data-copy>${icon('copy', 16)}Copy link</button></p>
    </section>
  </main></div>`);
  app.append(page);
  const stopClock = startClock(page);

  const video = page.querySelector<HTMLVideoElement>('video')!;
  const off = page.querySelector<HTMLElement>('[data-off]')!;
  const who = page.querySelector<HTMLElement>('[data-who]')!;
  const micBtn = page.querySelector<HTMLButtonElement>('[data-mic]')!;
  const camBtn = page.querySelector<HTMLButtonElement>('[data-cam]')!;
  const blocked = page.querySelector<HTMLElement>('[data-blocked]')!;
  const form = page.querySelector<HTMLFormElement>('.ready form')!;
  const nameInput = form.elements.namedItem('name') as HTMLInputElement;
  const exclude = form.elements.namedItem('exclude') as HTMLInputElement;
  const bars = Array.from(page.querySelectorAll<HTMLElement>('.meter i'));
  const ccCleanup = mountCaptionPicker(page.querySelector<HTMLButtonElement>('[data-cc]')!, page);

  nameInput.value = store.name;
  exclude.checked = store.excludeVoice;
  who.textContent = nameInput.value;
  nameInput.addEventListener('input', () => {
    who.textContent = nameInput.value;
    page.querySelector<HTMLElement>('[data-name-err]')!.hidden = true;
    nameInput.closest('.field')!.classList.remove('invalid');
  });

  const media: Media = { audio: null, video: null, micOn: true, camOn: true, speaker: '' };
  let handedOff = false;
  let callCleanup: (() => void) | null = null;
  let meterStop: (() => void) | null = null;

  const paint = () => {
    micBtn.classList.toggle('off', !media.micOn);
    micBtn.innerHTML = icon(media.micOn ? 'mic' : 'micOff', 24);
    const ml = media.micOn ? 'Turn off microphone' : 'Turn on microphone';
    micBtn.setAttribute('aria-label', ml); micBtn.dataset.tip = ml;
    camBtn.classList.toggle('off', !media.camOn);
    camBtn.innerHTML = icon(media.camOn ? 'cam' : 'camOff', 24);
    const cl = media.camOn ? 'Turn off camera' : 'Turn on camera';
    camBtn.setAttribute('aria-label', cl); camBtn.dataset.tip = cl;
    const showVideo = media.camOn && media.video;
    video.style.visibility = showVideo ? 'visible' : 'hidden';
    if (!showVideo) off.textContent = media.camOn ? 'Starting camera…' : 'Camera is off';
    off.hidden = !!showVideo;
  };

  const showBlocked = (what: string) => {
    blocked.hidden = false;
    blocked.innerHTML = `${icon('info', 18)}<span>Your browser blocked the ${what}. Allow it from the icon in the address bar, then try again.</span><button class="btn btn-text" type="button">Try again</button>`;
    blocked.querySelector('button')!.addEventListener('click', () => { blocked.hidden = true; void acquire(); });
  };

  const startMeter = (track: LocalAudioTrack) => {
    meterStop?.();
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    const meter = page.querySelector<HTMLElement>('.meter')!;
    let heardAt = -1e9;
    let raf = 0;
    const loop = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const lvl = media.micOn ? Math.min(1, peak / 50) : 0;
      // the level badge shows only while there is sound, so at rest nothing reads as a menu
      const now = performance.now();
      if (lvl > 0.12) heardAt = now;
      meter.classList.toggle('live', now - heardAt < 450);
      bars.forEach((b, i) => { b.style.height = `${[5, 9, 6][i] + lvl * [6, 9, 8][i]}px`; });
      raf = requestAnimationFrame(loop);
    };
    loop();
    meterStop = () => { cancelAnimationFrame(raf); void ctx.close(); };
  };

  async function acquire(kind: 'both' | 'audio' | 'video' = 'both', deviceId?: string) {
    if (kind !== 'video') {
      try {
        media.audio?.stop();
        media.audio = await createLocalAudioTrack({ deviceId, echoCancellation: true, noiseSuppression: true, autoGainControl: true });
        if (!media.micOn) await media.audio.mute();
        startMeter(media.audio);
      } catch {
        media.audio = null; media.micOn = false; showBlocked('microphone');
      }
    }
    if (kind !== 'audio' && media.camOn) {
      try {
        media.video?.stop();
        media.video = await createLocalVideoTrack({ deviceId, resolution: VideoPresets.h720.resolution });
        media.video.attach(video);
      } catch {
        media.video = null; media.camOn = false; showBlocked('camera');
      }
    }
    paint();
    await fillDevices();
  }

  async function fillDevices() {
    for (const kind of ['audioinput', 'audiooutput', 'videoinput'] as MediaDeviceKind[]) {
      const sel = page.querySelector<HTMLSelectElement>(`[data-dev="${kind}"]`)!;
      const list = await Room.getLocalDevices(kind, false).catch(() => [] as MediaDeviceInfo[]);
      const current = kind === 'audioinput' ? media.audio?.mediaStreamTrack.getSettings().deviceId
        : kind === 'videoinput' ? media.video?.mediaStreamTrack.getSettings().deviceId : media.speaker;
      sel.innerHTML = list.length
        ? list.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === current ? 'selected' : ''}>${esc(d.label || `Device ${i + 1}`)}</option>`).join('')
        : `<option value="">${kind === 'audiooutput' ? 'System default' : 'No device found'}</option>`;
      sel.closest('.device')!.toggleAttribute('hidden', kind === 'audiooutput' && !('setSinkId' in HTMLMediaElement.prototype));
    }
  }
  page.querySelectorAll<HTMLSelectElement>('[data-dev]').forEach((sel) => sel.addEventListener('change', () => {
    const kind = sel.dataset.dev!;
    if (kind === 'audiooutput') media.speaker = sel.value;
    else void acquire(kind === 'audioinput' ? 'audio' : 'video', sel.value);
  }));

  micBtn.addEventListener('click', async () => {
    if (!media.audio) { media.micOn = true; await acquire('audio'); return; }
    media.micOn = !media.micOn;
    if (media.micOn) await media.audio.unmute(); else await media.audio.mute();
    paint();
  });
  camBtn.addEventListener('click', async () => {
    media.camOn = !media.camOn;
    if (media.camOn) await acquire('video');
    else { media.video?.stop(); media.video = null; paint(); }
  });

  page.querySelector('[data-copy]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    await navigator.clipboard.writeText(roomLink(code)).catch(() => {});
    b.innerHTML = `${icon('check', 16)}Copied`;
    setTimeout(() => { b.innerHTML = `${icon('copy', 16)}Copy link`; }, 1800);
  });

  // Who is already here, and the space's name when this is a space.
  const here = page.querySelector<HTMLElement>('[data-here]')!;
  const title = page.querySelector<HTMLElement>('[data-title]')!;
  const frame = page.querySelector<HTMLElement>('[data-frame]')!;
  const ico = page.querySelector<HTMLElement>('[data-ico]')!;
  let spaceName = '';
  // a space's room page wears its colour: the icon from its row sits by the name, and your camera sits on its plate
  const showSpace = (name: string) => {
    if (spaceName === name) return;
    spaceName = name;
    title.textContent = name;
    document.title = `${name} · realize`;
    const hue = coverHue(code);
    frame.style.setProperty('--hue', hue);
    frame.classList.add('plated');
    ico.style.setProperty('--hue', hue);
    ico.style.viewTransitionName = 'space-art';
    ico.textContent = coverLetter(name);
    ico.hidden = false;
  };
  if (lastCoverFor(code)) showSpace(lastCoverFor(code));
  const loadHere = () => api.room(code).then((r) => {
    if (r.space) showSpace(r.space.name);
    const n = r.people.length;
    here.textContent = !n ? 'No one else is here yet'
      : n === 1 ? `${r.people[0]} is in this call`
      : n === 2 ? `${r.people[0]} and ${r.people[1]} are in this call`
      : `${r.people[0]}, ${r.people[1]} and ${n - 2} more are in this call`;
  }).catch(() => { here.textContent = ''; });
  void loadHere();
  const poll = setInterval(loadHere, 5000);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) {
      page.querySelector<HTMLElement>('[data-name-err]')!.hidden = false;
      nameInput.closest('.field')!.classList.add('invalid');
      nameInput.focus();
      return;
    }
    store.name = name;
    store.excludeVoice = exclude.checked;
    const btn = page.querySelector<HTMLButtonElement>('[data-join]')!;
    const err = page.querySelector<HTMLElement>('[data-join-err]')!;
    btn.disabled = true; btn.textContent = 'Joining…'; err.hidden = true;
    try {
      const j = await api.join(code, name);
      handedOff = true;
      meterStop?.();
      clearInterval(poll);
      stopClock();
      ccCleanup();
      app.replaceChildren();
      callCleanup = startCall(app, { code, name, token: j.token, identity: j.identity, title: spaceName || code, media, excludeVoice: exclude.checked, captions: store.captionsOn });
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Join now';
      err.textContent = (e as Error).message === 'unknown_room'
        ? "This meeting was removed. Ask whoever invited you for a new link."
        : "Couldn't join the call. Check your connection and try again.";
      err.hidden = false;
    }
  });

  paint();
  void acquire();

  return () => {
    clearInterval(poll);
    stopClock();
    ccCleanup();
    meterStop?.();
    if (!handedOff) { media.audio?.stop(); media.video?.stop(); }
    callCleanup?.();
  };
}
