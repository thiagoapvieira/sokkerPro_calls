"""Live captions, and translated captions, for calls.

A hidden participant joins the room, listens to each microphone separately and
streams only the speech (silence is cut by a voice detector) to Soniox. Captions
go back to the room over the data channel, topic "captions":

    {"id", "pid", "name", "final", "interim", "done", "t", "lang", "tls"}   the words as spoken
    {"id", "pid", "name", "final", "interim", "done", "t", "tl", "of", "oi"} the same speech in language tl,
                                                                            with the spoken words (of/oi) it translates

Translation: each person picks the language they read captions in (participant
attribute tr="pt"; empty = as spoken). Soniox translates one way per stream, and a
translated stream also returns the spoken words (words already in the target language
come back as they are). So for each speaker the agent runs one stream per language that
somebody reads in (the first of them also supplies the original line), or one plain
stream when nobody needs a translation. Streams don't depend on what the speaker speaks:
people switch languages mid-conversation, and a stream chosen from their last sentence
would leave the next one untranslated. "tls" on an original line lists the languages that
line is being translated into: readers of those wait for the translated line instead.
A translated line carries the spoken words (of/oi) only when it is a translation; words
already in the reader's language show once.

Sentences: the voice detector notices a pause after 0.45 s, but a line is closed only
after FINALIZE_AFTER_S more of quiet, so a short pause inside a sentence doesn't break it.
Soniox's own end-of-sentence detection is off for the same reason (it splits on such pauses
and translates the halves apart); a long line without pauses ends at its next full stop.

It only sends audio while at least one person in the room has captions turned
on (participant attribute captions="1"), skips anyone with no_transcribe="1",
and leaves the room after IDLE_LEAVE_S seconds with nobody watching captions.
Finished original lines are appended to data/transcripts/<room>.jsonl.

Cost: Soniox bills real-time streams for the whole time they are open, silence
included. So each stream opens only when its speaker starts talking and closes
after IDLE_CLOSE_S without speech, or at once when captions go off or they opt out.

Latency: a new connection takes Soniox about half a second to set up. While captions
are on, the agent keeps SPARES connections open with no stream started (Soniox bills
streams, which begin with the start request), so a stream that starts after a pause
skips that setup.
"""

from __future__ import annotations

import asyncio
import collections
import json
import logging
import os
import time
import uuid
from pathlib import Path

import aiohttp
from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import AgentServer, AutoSubscribe, JobContext, JobProcess, cli
from livekit.agents import vad as agents_vad
from livekit.plugins import silero

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

SONIOX_URL = os.getenv("SONIOX_URL", "wss://stt-rt.soniox.com/transcribe-websocket")
SONIOX_MODEL = os.getenv("SONIOX_MODEL", "stt-rt-v6")
LANG = os.getenv("TRANSCRIBE_LANG", "en")  # what people are assumed to speak until Soniox hears otherwise
TOPIC = "captions"
SAMPLE_RATE = 16000
PREROLL_S = 0.6  # audio kept from before the voice detector fires
IDLE_LEAVE_S = float(os.getenv("CAPTIONS_IDLE_LEAVE_S", "60"))
IDLE_CLOSE_S = float(os.getenv("SONIOX_IDLE_CLOSE_S", "10"))  # close a stream after this long without speech
# extra quiet (after the voice detector's 0.45 s) before a sentence is closed: a shorter pause continues the line
FINALIZE_AFTER_S = float(os.getenv("FINALIZE_AFTER_S", "0.8"))
# Soniox's own sentence end (<end>) fires on a pause inside a sentence too, and then translates the halves apart.
# Off by default: sentences end on our finalize after a real pause, or when a long line reaches a full stop.
SONIOX_ENDPOINTS = os.getenv("SONIOX_ENDPOINTS", "0") == "1"
LONG_LINE_CHARS = 280  # without a pause, a line this long ends at its next full stop
END_WAIT_S = 4.0  # after "end of audio", how long to wait for Soniox's last tokens
SPARES = int(os.getenv("SONIOX_SPARES", "2"))  # connections kept ready while captions are on
SPARE_MAX_AGE_S = 300.0
SPARE_KEEPALIVE_S = 20.0  # Soniox drops a connection with no start request after 40 s of silence
TRANSCRIPTS = ROOT / "data" / "transcripts"
TRANSCRIPTS.mkdir(parents=True, exist_ok=True)

# Languages Soniox translates between (docs.soniox.com/translation/supported-languages).
TR_LANGS = frozenset(
    "af sq ar az eu be bn bs bg ca zh hr cs da nl en et fi fr gl de el gu he hi hu id it ja kn kk ko lv lt "
    "mk ms ml mr no fa pl pt pa ro ru sr sk sl es sw sv tl ta te th tr uk ur vi cy".split()
)
MARKERS = ("<end>", "<fin>")  # end of a sentence (Soniox's endpoint) / answer to our finalize
MIN_LANG_CHARS = 12  # a sentence must be at least this long to change what we think someone speaks

log = logging.getLogger("transcriber")


def wants_captions(p: rtc.Participant) -> bool:
    """Someone needs the speech transcribed: captions on, or context cards on (they read the same lines)."""
    return p.attributes.get("captions") == "1" or p.attributes.get("ctx") == "1"


def opted_out(p: rtc.Participant) -> bool:
    return p.attributes.get("no_transcribe") == "1"


def reads_in(p: rtc.Participant) -> str:
    """Language this person reads captions in ("" = as spoken). Attributes come from clients: check them."""
    v = p.attributes.get("tr", "")
    return v if v in TR_LANGS else ""


def auth() -> dict[str, str]:
    # The key travels with the connection: from 15 Jan 2027 Soniox refuses keys sent only in the start request.
    return {"Authorization": f"Bearer {os.environ['SONIOX_API_KEY']}"}


async def _close_quietly(ws: aiohttp.ClientWebSocketResponse) -> None:
    try:
        await ws.close()
    except Exception:
        pass


class Spares:
    """Soniox connections opened ahead of time, with no stream started yet."""

    def __init__(self, http: aiohttp.ClientSession):
        self._http = http
        self.want = 0
        self._ready: list[dict] = []
        self._wake = asyncio.Event()
        self._retry_at = 0.0
        self._pings: set[asyncio.Task] = set()
        self._task = asyncio.create_task(self._loop())

    async def take(self) -> aiohttp.ClientWebSocketResponse | None:
        """A live connection to send a start request on, or None (then the caller connects itself)."""
        self._wake.set()  # top up again right away
        while self._ready:
            e = self._ready.pop(0)
            if e["watch"].done():  # Soniox closed it (or sent an error): useless
                await _close_quietly(e["ws"])
                continue
            e["watch"].cancel()
            try:
                await e["watch"]
            except (asyncio.CancelledError, Exception):
                pass
            if not e["ws"].closed and time.monotonic() - e["born"] < SPARE_MAX_AGE_S:
                return e["ws"]
            await _close_quietly(e["ws"])
        return None

    async def close(self) -> None:
        self._task.cancel()
        for e in self._ready:
            e["watch"].cancel()
            await _close_quietly(e["ws"])
        self._ready.clear()

    async def _watch(self, ws: aiohttp.ClientWebSocketResponse) -> None:
        # Nothing arrives before a stream starts, so anything that does means trouble.
        msg = await ws.receive()
        if msg.type == aiohttp.WSMsgType.TEXT:
            log.warning("spare soniox connection refused: %s", str(msg.data)[:200])
            self._retry_at = time.monotonic() + 30  # e.g. too many connections: back off

    def _ping(self, e: dict) -> None:
        async def go() -> None:
            try:
                await e["ws"].send_str('{"type": "keepalive"}')
            except Exception:
                e["watch"].cancel()
        t = asyncio.create_task(go())
        self._pings.add(t)
        t.add_done_callback(self._pings.discard)
        e["ka"] = time.monotonic()

    async def _loop(self) -> None:
        while True:
            try:
                await asyncio.wait_for(self._wake.wait(), 1.0)
            except asyncio.TimeoutError:
                pass
            self._wake.clear()
            now = time.monotonic()
            keep = []
            for e in self._ready:  # no awaits in here: take() may run meanwhile
                if e["watch"].done() or e["ws"].closed or now - e["born"] > SPARE_MAX_AGE_S or len(keep) >= self.want:
                    e["watch"].cancel()
                    asyncio.create_task(_close_quietly(e["ws"]))
                    continue
                if now - e["ka"] > SPARE_KEEPALIVE_S:
                    self._ping(e)
                keep.append(e)
            self._ready = keep
            while len(self._ready) < self.want and time.monotonic() >= self._retry_at:
                try:
                    ws = await self._http.ws_connect(SONIOX_URL, headers=auth(), heartbeat=None)
                except Exception as err:
                    log.warning("couldn't open a spare soniox connection: %s", err)
                    self._retry_at = time.monotonic() + 30
                    break
                t = time.monotonic()
                self._ready.append({"ws": ws, "born": t, "ka": t, "watch": asyncio.create_task(self._watch(ws))})


_STOP = object()  # queue marker: end this stream after what is already queued


class Soniox:
    """One real-time Soniox stream, open only while its speaker talks.

    send_audio() opens the stream if needed (audio waits in the queue while it connects,
    so nothing is lost). The stream ends itself after IDLE_CLOSE_S without audio, and
    stop() ends it right away. Ending is graceful: Soniox gets "end of audio", returns
    the last tokens and closes.
    """

    def __init__(self, http: aiohttp.ClientSession, spares: Spares | None, config, on_response, label: str):
        self._http = http
        self._spares = spares
        self._config = config
        self._on_response = on_response
        self._label = label
        self._out: asyncio.Queue = asyncio.Queue()
        self._task: asyncio.Task | None = None
        self.last_audio = 0.0
        self._stopped = False  # stop() asked: don't reopen unless new speech arrives
        self.audio_ms = 0.0  # speech sent
        self.open_ms = 0.0   # time streams were open (what Soniox bills)
        self.opens = 0
        self.spare_opens = 0
        self._speech_at = 0.0  # when the audio that opened this stream arrived (to log how fast words came back)
        self._via = ""

    @property
    def is_open(self) -> bool:
        return self._task is not None and not self._task.done()

    def send_audio(self, pcm: bytes) -> None:
        self.audio_ms += len(pcm) / 2 / SAMPLE_RATE * 1000
        self.last_audio = time.monotonic()
        self._stopped = False
        self._out.put_nowait(pcm)
        if not self.is_open:
            self._speech_at = time.monotonic()
            self._task = asyncio.create_task(self._run())

    def finalize(self) -> None:
        if self.is_open:
            self._out.put_nowait('{"type": "finalize"}')

    def stop(self) -> None:
        self._stopped = True
        if self.is_open:
            self._out.put_nowait(_STOP)

    async def close(self) -> None:
        """Ends the stream gracefully (bounded wait), then makes sure nothing is left running."""
        if self.is_open:
            self.stop()
            try:
                await asyncio.wait_for(asyncio.shield(self._task), END_WAIT_S + 3)
            except (asyncio.TimeoutError, asyncio.CancelledError, Exception):
                pass
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass

    def _wanted(self) -> bool:
        """Reconnect after a drop only if there is audio waiting or the person spoke just now."""
        pending = any(isinstance(x, bytes) for x in list(self._out._queue))  # noqa: SLF001
        if self._stopped:
            return pending
        return pending or time.monotonic() - self.last_audio < IDLE_CLOSE_S

    async def _connect(self) -> aiohttp.ClientWebSocketResponse:
        start = json.dumps(self._config())
        ws = await self._spares.take() if self._spares else None
        if ws is not None:
            try:
                await ws.send_str(start)
                self.spare_opens += 1
                self._via = "ready connection"
                return ws
            except Exception:
                await _close_quietly(ws)
        ws = await self._http.ws_connect(SONIOX_URL, headers=auth(), heartbeat=None)
        try:
            await ws.send_str(start)
        except Exception:
            await _close_quietly(ws)
            raise
        self._via = "new connection"
        return ws

    async def _run(self) -> None:
        delay = 0.5
        while True:
            opened_at = None
            ws = None
            try:
                ws = await self._connect()
                opened_at = time.monotonic()
                self.opens += 1
                delay = 0.5
                sender = asyncio.create_task(self._send(ws))
                receiver = asyncio.create_task(self._recv(ws))
                try:
                    done, _ = await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
                    if sender in done and receiver not in done and sender.exception() is None:
                        # we sent "end of audio": let Soniox return the last words
                        try:
                            await asyncio.wait_for(asyncio.shield(receiver), END_WAIT_S)
                        except asyncio.TimeoutError:
                            pass
                finally:
                    sender.cancel()
                    receiver.cancel()
            except asyncio.CancelledError:
                raise
            except Exception as e:  # network trouble
                log.warning("soniox connection failed (%s): %s", self._label, e)
            finally:
                if ws is not None:
                    await _close_quietly(ws)
                if opened_at is not None:
                    self.open_ms += (time.monotonic() - opened_at) * 1000
                    log.info("soniox stream for %s closed after %.1f s", self._label, time.monotonic() - opened_at)
            # drop leading stop markers; reopen only if speech is still waiting
            while not self._out.empty() and self._out._queue[0] is _STOP:  # noqa: SLF001
                self._out.get_nowait()
            if not self._wanted():
                return
            await asyncio.sleep(delay)
            delay = min(delay * 2, 8)

    async def _recv(self, ws: aiohttp.ClientWebSocketResponse) -> None:
        async for msg in ws:
            if msg.type != aiohttp.WSMsgType.TEXT:
                continue
            data = json.loads(msg.data)
            if data.get("error_code"):
                log.warning("soniox error %s: %s", data["error_code"], data.get("error_message"))
                return
            if self._speech_at and any(t.get("text", "").strip() not in ("", *MARKERS) for t in data.get("tokens", [])):
                log.info("soniox stream for %s: first words %.0f ms after the speech that opened it (%s)",
                         self._label, (time.monotonic() - self._speech_at) * 1000, self._via)
                self._speech_at = 0.0
            self._on_response(data)
            if data.get("finished"):
                return

    async def _send(self, ws: aiohttp.ClientWebSocketResponse) -> None:
        """Sends queued audio; ends the stream (empty frame = end of audio) on stop() or after
        IDLE_CLOSE_S without speech. Keepalive every 5 s while idle so Soniox doesn't drop us."""
        last_sent = time.monotonic()
        while True:
            try:
                item = await asyncio.wait_for(self._out.get(), timeout=1)
            except asyncio.TimeoutError:
                now = time.monotonic()
                if now - self.last_audio > IDLE_CLOSE_S:
                    await ws.send_str("")  # end of audio (Soniox wants an empty *text* frame)
                    return
                if now - last_sent >= 5:
                    await ws.send_str('{"type": "keepalive"}')
                    last_sent = now
                continue
            if item is _STOP:
                await ws.send_str("")
                return
            if isinstance(item, bytes):
                await ws.send_bytes(item)
            else:
                await ws.send_str(item)
            last_sent = time.monotonic()


class Line:
    def __init__(self, t: int, owned: bool = True):
        self.id = uuid.uuid4().hex[:12]
        self.t = t
        self.owned = owned  # original lines: only the speaker's primary stream publishes them
        self.final = ""
        self.interim = ""
        self.langs: collections.Counter[str] = collections.Counter()
        self.src: "Line | None" = None  # a translated line: the spoken words it translates
        self.translated = False  # a translated line: Soniox sent translated words (not only words already in the language)

    def has_text(self) -> bool:
        return bool(self.final.strip() or self.interim.strip())

    def lang(self) -> str:
        top = self.langs.most_common(1)
        return top[0][0] if top else ""


def _at_stop(line: "Line | None") -> bool:
    return line is not None and line.final.rstrip().endswith((".", "?", "!", "…", "。", "？", "！")) and not line.interim.strip()


class Channel:
    """One Soniox stream of a speaker: as spoken (key "") or translated into `key`."""

    def __init__(self, sp: "Speaker", key: str):
        self.sp = sp
        self.key = key
        self.primary = False
        self.soniox = Soniox(sp.ctl.http, sp.ctl.spares, self._config, self._on_response,
                             f"{sp.p.identity}/{key or 'as spoken'}")
        self.orig: Line | None = None
        self.tr: Line | None = None
        self.last_end = 0
        # Soniox translates a phrase only once it has settled, 1-3 s after its first word. So a translated
        # line carries the spoken words too ("of"/"oi"): readers see them at once, above the translation.

    def _config(self) -> dict:
        hints = list(dict.fromkeys([self.sp.spoken, LANG]))
        cfg = {
            "model": SONIOX_MODEL,
            "audio_format": "pcm_s16le",
            "sample_rate": SAMPLE_RATE,
            "num_channels": 1,
            "language_hints": hints,
            "enable_language_identification": True,
            "enable_endpoint_detection": SONIOX_ENDPOINTS,
        }
        if self.key:
            cfg["translation"] = {"type": "one_way", "target_language": self.key}
        return cfg

    def set_primary(self, on: bool) -> None:
        if self.primary and not on and self.orig and self.orig.owned:
            # another stream now supplies the original lines: close ours here
            self.orig.final = (self.orig.final + self.orig.interim).strip()
            self.orig.interim = ""
            self._end_orig()
        self.primary = on

    def _line_t(self) -> int:
        # new speech since the last line ended: stamp the line with when the person started talking
        return max(self.sp.utt_t, self.last_end)

    def _on_response(self, data: dict) -> None:
        o_fin, o_int, t_fin, t_int = "", "", "", ""
        langs: collections.Counter[str] = collections.Counter()
        ended = False
        translated = False
        for tok in data.get("tokens", []):
            text = tok.get("text", "")
            if text in MARKERS:
                ended = True
                continue
            status = tok.get("translation_status") or "none"
            fin = bool(tok.get("is_final"))
            if status != "translation":  # words as spoken ("none" = not translated, e.g. already in the target language)
                if fin:
                    o_fin += text
                    if tok.get("language"):
                        langs[tok["language"]] += len(text.strip())
                else:
                    o_int += text
            if self.key:
                if status == "original":  # spoken words waiting for their translation: they travel as "of"/"oi"
                    continue
                if status == "translation" and text.strip():
                    translated = True
                if fin:  # the translation, or words already in the target language
                    t_fin += text
                else:
                    t_int += text

        o_changed = self._update("orig", o_fin, o_int, langs)
        t_changed = False
        if self.key:
            # the translated line starts with the first spoken words, so they show before the translation lands
            t_changed = self._update("tr", t_fin, t_int, None, force=bool(self.orig and self.orig.has_text()))
            if self.tr and self.tr.src is None and self.orig is not None:
                self.tr.src = self.orig
            if self.tr and translated:
                self.tr.translated = True

        if data.get("finished"):  # the stream closed: whatever is left ends the sentence
            for line in (self.orig, self.tr):
                if line:
                    line.final = (line.final + line.interim).strip()
                    line.interim = ""
            ended = True
        if (not ended and self.orig and len(self.orig.final) >= LONG_LINE_CHARS and _at_stop(self.orig)
                and (not self.key or _at_stop(self.tr))):
            # someone talking on without a pause: close the paragraph at a full stop (once its translation caught up)
            ended = True
        if ended:
            self._end_orig()
            self._end_tr()
            return
        if o_changed and self.orig and self.orig.has_text():
            self._publish_orig(done=False)
        if self.key and (t_changed or o_changed) and self.tr and self._tr_has_text(self.tr):
            self._publish_tr(done=False)

    def _update(self, which: str, fin: str, interim: str, langs, force: bool = False) -> bool:
        line: Line | None = getattr(self, which)
        if line is None:
            if not fin and not interim.strip() and not force:
                return False
            line = Line(self._line_t(), owned=self.primary if which == "orig" else True)
            setattr(self, which, line)
        line.final += fin
        if langs:
            line.langs.update(langs)
        changed = bool(fin) or interim != line.interim
        line.interim = interim
        return changed

    def _end_orig(self) -> None:
        line, self.orig = self.orig, None
        if line is None:
            return
        self.last_end = int(time.time() * 1000)
        if not line.final.strip():
            return
        if line.owned:
            self._publish_orig(done=True, line=line)
            self.sp.ctl.save_line(self.sp, line.t, line.final.strip())
            lang = line.lang()
            if lang and line.langs[lang] >= MIN_LANG_CHARS:
                self.sp.heard(lang)

    @staticmethod
    def _tr_has_text(line: Line) -> bool:
        return line.has_text() or bool(line.src and line.src.has_text())

    def _end_tr(self) -> None:
        line, self.tr = self.tr, None
        if line is None:
            return
        self.last_end = int(time.time() * 1000)
        if line.final.strip() or (line.src and (line.src.final + line.src.interim).strip()):
            self._publish_tr(done=True, line=line)

    def _tls(self) -> list[str]:
        """Languages this channel's original lines are being translated into right now."""
        if self.key not in self.sp.want:  # winding down: only its own translation follows
            return [self.key] if self.key else []
        return [k for k in self.sp.want if k]

    def _publish_orig(self, done: bool, line: Line | None = None) -> None:
        line = line or self.orig
        if not line.owned:
            return
        self.sp.ctl.publish({
            "id": line.id,
            "pid": self.sp.p.identity,
            "name": self.sp.p.name or self.sp.p.identity,
            "final": line.final.strip() if done else line.final.lstrip(),
            "interim": "" if done else line.interim,
            "done": done,
            "t": line.t,
            "lang": line.lang(),
            "tls": self._tls(),
        })

    def _publish_tr(self, done: bool, line: Line | None = None) -> None:
        line = line or self.tr
        # the spoken words go above the line while its translation is on the way or once it is a translation;
        # words that were already in the reader's language show once, not twice
        src = line.src if (line.translated or not line.has_text()) else None
        self.sp.ctl.publish({
            "id": line.id,
            "pid": self.sp.p.identity,
            "name": self.sp.p.name or self.sp.p.identity,
            "final": line.final.strip() if done else line.final.lstrip(),
            "interim": "" if done else line.interim,
            "done": done,
            "t": line.t,
            "tl": self.key,
            # the spoken words this line translates, shown above it
            "of": ((src.final + src.interim).strip() if done else src.final.lstrip()) if src else "",
            "oi": ("" if done else src.interim) if src else "",
        })

    async def close(self) -> None:
        await self.soniox.close()
        for line in (self.orig, self.tr):
            if line:
                line.final = (line.final + line.interim).strip()
                line.interim = ""
        self._end_orig()
        self._end_tr()


class Speaker:
    """Microphone of one participant -> voice detector -> Soniox stream(s) -> captions."""

    def __init__(self, room_ctl: "RoomCaptions", participant: rtc.RemoteParticipant, track: rtc.Track):
        self.ctl = room_ctl
        self.p = participant
        self.spoken = LANG
        self.channels: dict[str, Channel] = {}
        self.want: list[str] = []  # channel keys getting this person's audio; the first supplies original lines
        self.vad = room_ctl.vad.stream()
        self.audio = rtc.AudioStream(track, sample_rate=SAMPLE_RATE, num_channels=1)
        self.speaking = False
        self.utt_t = int(time.time() * 1000)
        self.preroll: collections.deque[bytes] = collections.deque()
        self.preroll_ms = 0.0
        self._fin_task: asyncio.Task | None = None
        self._tasks = [asyncio.create_task(self._pump()), asyncio.create_task(self._vad_events())]

    def reconcile(self) -> None:
        """Which streams this voice needs now: none (captions off / opted out), one per language somebody
        reads in, or a plain one. Not "minus what this person speaks": they may switch language at any
        moment, and the first sentence in the new language would go untranslated. Streams no longer
        needed end at once."""
        want: list[str] = []
        if self.ctl.active and not opted_out(self.p):
            want = sorted(self.ctl.targets()) or [""]
        if want != self.want:
            log.info("%s (speaks %s): streams %s", self.p.identity, self.spoken, [k or "as spoken" for k in want] or "none")
        if not want and self.speaking:
            self.speaking = False
        for key, ch in self.channels.items():
            if key not in want and ch.soniox.is_open:
                ch.soniox.finalize()
                ch.soniox.stop()
        self.want = want
        for i, key in enumerate(want):
            ch = self.channels.get(key)
            if ch is None:
                ch = self.channels[key] = Channel(self, key)
            ch.set_primary(i == 0)

    def heard(self, lang: str) -> None:
        if lang in TR_LANGS and lang != self.spoken:
            log.info("%s now speaking %s (was %s)", self.p.identity, lang, self.spoken)
            self.spoken = lang
            self.reconcile()

    def check(self) -> None:
        """Called every second: follow captions on/off, opt-outs and language choices."""
        self.reconcile()

    def _send(self, pcm: bytes) -> None:
        for key in self.want:
            self.channels[key].soniox.send_audio(pcm)

    def _finalize_later(self) -> None:
        """Close the sentence once the quiet has lasted FINALIZE_AFTER_S more, unless speech comes back first."""
        self._cancel_finalize()

        async def go() -> None:
            await asyncio.sleep(FINALIZE_AFTER_S)
            if not self.speaking:
                for key in self.want:
                    self.channels[key].soniox.finalize()
        self._fin_task = asyncio.create_task(go())

    def _cancel_finalize(self) -> None:
        if self._fin_task and not self._fin_task.done():
            self._fin_task.cancel()
        self._fin_task = None

    async def close(self) -> None:
        self._cancel_finalize()
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        await self.vad.aclose()
        await self.audio.aclose()
        await asyncio.gather(*(ch.close() for ch in self.channels.values()), return_exceptions=True)

    def stats(self) -> tuple[float, float, int, int]:
        s = [ch.soniox for ch in self.channels.values()]
        return (sum(x.audio_ms for x in s), sum(x.open_ms for x in s), sum(x.opens for x in s), sum(x.spare_opens for x in s))

    async def _pump(self) -> None:
        async for ev in self.audio:
            frame = ev.frame
            self.vad.push_frame(frame)
            pcm = frame.data.tobytes()
            if self.speaking and self.want:
                self._send(pcm)
            else:
                self.preroll.append(pcm)
                self.preroll_ms += frame.duration * 1000
                while self.preroll_ms > PREROLL_S * 1000 and self.preroll:
                    old = self.preroll.popleft()
                    self.preroll_ms -= len(old) / 2 / SAMPLE_RATE * 1000

    async def _vad_events(self) -> None:
        async for ev in self.vad:
            if ev.type == agents_vad.VADEventType.START_OF_SPEECH:
                self._cancel_finalize()  # a short pause: the same sentence goes on
                self.reconcile()
                if not self.want:
                    continue
                self.speaking = True
                self.utt_t = int(time.time() * 1000) - int(self.preroll_ms)
                while self.preroll:
                    self._send(self.preroll.popleft())
                self.preroll_ms = 0
            elif ev.type == agents_vad.VADEventType.END_OF_SPEECH and self.speaking:
                self.speaking = False
                # Close the sentence soon instead of waiting for Soniox to notice the pause (it never would:
                # the quiet isn't sent), but not on a short pause inside a sentence.
                self._finalize_later()


class RoomCaptions:
    def __init__(self, ctx: JobContext, vad: agents_vad.VAD):
        self.ctx = ctx
        self.room = ctx.room
        self.vad = vad
        self.http = aiohttp.ClientSession()
        self.spares = Spares(self.http)
        self.speakers: dict[str, Speaker] = {}  # track sid -> Speaker
        self.audio_sent_ms = 0.0
        self.open_ms = 0.0
        self.opens = 0
        self.spare_opens = 0
        self.started = time.monotonic()
        self.file = TRANSCRIPTS / f"{self.room.name}.jsonl"
        self._send_q: asyncio.Queue[bytes] = asyncio.Queue()
        self._sender = asyncio.create_task(self._send_loop())

    @property
    def active(self) -> bool:
        return any(wants_captions(p) for p in self.room.remote_participants.values())

    def targets(self) -> set[str]:
        """Languages that people with captions on have asked to read them in."""
        return {reads_in(p) for p in self.room.remote_participants.values() if wants_captions(p)} - {""}

    def publish(self, msg: dict) -> None:
        self._send_q.put_nowait(json.dumps(msg, ensure_ascii=False).encode())

    async def _send_loop(self) -> None:
        while True:
            payload = await self._send_q.get()
            try:
                await self.room.local_participant.publish_data(payload, reliable=True, topic=TOPIC)
            except Exception as e:
                log.warning("publish failed: %s", e)

    def save_line(self, sp: Speaker, t: int, text: str) -> None:
        if not text:
            return
        row = {"t": t, "pid": sp.p.identity, "name": sp.p.name or sp.p.identity, "text": text}
        with self.file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    def add(self, track: rtc.Track, pub: rtc.RemoteTrackPublication, p: rtc.RemoteParticipant) -> None:
        if track.kind != rtc.TrackKind.KIND_AUDIO or pub.source != rtc.TrackSource.SOURCE_MICROPHONE:
            return
        if pub.sid not in self.speakers:
            self.speakers[pub.sid] = Speaker(self, p, track)
            log.info("listening to %s", p.identity)

    async def remove(self, sid: str) -> None:
        sp = self.speakers.pop(sid, None)
        if sp:
            await sp.close()
            a, o, n, s = sp.stats()
            self.audio_sent_ms += a
            self.open_ms += o
            self.opens += n
            self.spare_opens += s

    async def close(self) -> None:
        for sid in list(self.speakers):
            await self.remove(sid)
        self._sender.cancel()
        await self.spares.close()
        await self.http.close()
        log.info("room %s: in room %.0f s; speech sent %.1f s; Soniox streams open %.1f s (billed) in %d openings (%d on a ready connection)",
                 self.room.name, time.monotonic() - self.started, self.audio_sent_ms / 1000, self.open_ms / 1000,
                 self.opens, self.spare_opens)


def setup(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load(min_silence_duration=0.45, min_speech_duration=0.05)


MAX_ROOMS = int(os.getenv("CAPTIONS_MAX_ROOMS", "20"))


def load(srv: AgentServer) -> float:
    # By default LiveKit measures the whole machine's CPU, and this server is shared with other busy
    # services: above 70% it stopped taking caption jobs for seconds at a time. Count our own rooms instead.
    return min(1.0, len(srv.active_jobs) / MAX_ROOMS)


server = AgentServer(
    setup_fnc=setup,
    load_fnc=load,
    host="127.0.0.1",
    port=int(os.getenv("AGENT_HTTP_PORT", "7891")),
    num_idle_processes=1,
)


@server.rtc_session(agent_name="transcriber")
async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    room = ctx.room
    rc = RoomCaptions(ctx, ctx.proc.userdata["vad"])
    await room.local_participant.set_attributes({"role": "captions"})

    @room.on("track_subscribed")
    def _on_sub(track, pub, p):
        rc.add(track, pub, p)

    @room.on("track_unsubscribed")
    def _on_unsub(track, pub, p):
        asyncio.create_task(rc.remove(pub.sid))

    for p in room.remote_participants.values():
        for pub in p.track_publications.values():
            if pub.track is not None:
                rc.add(pub.track, pub, p)

    ctx.add_shutdown_callback(rc.close)

    # Leave once nobody has had captions on for IDLE_LEAVE_S.
    idle_since: float | None = None
    while room.isconnected():
        await asyncio.sleep(1)
        rc.spares.want = SPARES if rc.active else 0
        for sp in list(rc.speakers.values()):
            sp.check()  # captions off, voice excluded, language changed: adjust streams now
        if rc.active:
            idle_since = None
        elif idle_since is None:
            idle_since = time.monotonic()
        elif time.monotonic() - idle_since > IDLE_LEAVE_S:
            log.info("nobody watching captions in %s, leaving", room.name)
            break
    ctx.shutdown("captions idle")


if __name__ == "__main__":
    cli.run_app(server)
