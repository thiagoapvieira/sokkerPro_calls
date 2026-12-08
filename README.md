# realize — meetings and chat

Video and audio calls, screen sharing, chat, and opt-in live captions (Soniox), translated into each person's own language.

Public address: **https://sokkerpro.com/realizemeeting/**. Everything is behind one shared password.

## Password and security

- The password screen is server-rendered by `server/login.js`, with no scripts. `server/auth.js` holds:
  - the scrypt hash check,
  - the signed session cookie: HttpOnly, Secure, SameSite=Lax, path `/realizemeeting/`, valid for 7 days,
  - the brute-force limits: 5 wrong passwords per IP in 15 minutes lock that IP, and past 60 failures in 15 minutes every attempt waits 3 seconds.
- `.env` holds only the hash (`REALIZE_PASS_HASH`) and `REALIZE_SESSION_SECRET`.
- Change the password with the script below. Changing it signs everyone out.

  ```bash
  cd /root/pro/calls && node server/set-password.mjs && pm2 restart calls-server
  ```

- Without a session, everything except the password screen and its CSS, logo and fonts is refused: pages, API, LiveKit signaling and the WebSocket.
- Only `/lk/rtc` is proxied to LiveKit, never its admin API.
- Writes must be same-origin, and API writes must be JSON.
- The captions agent is recognised by its participant kind, not by attributes.
- User tokens cannot publish raw data packets, so nobody can fake captions or chat.
- Attack regression test. It plays an intruder against the password screen and the API (41 checks). Some checks have to sign in successfully, so it needs a password. The real one is stored nowhere, so this script starts a second copy of the server on port 7899 with a throwaway password, attacks that copy, then stops it and removes the test space it creates:

  ```bash
  cd /root/pro/calls && bash test/attack-local.sh
  ```

## nginx

- `/etc/nginx/snippets/realizemeeting.conf` and `realizemeeting-proxy.conf` are included in both 443 server blocks of `/etc/nginx/sites-enabled/www.sokkerpro.com`. The backup from before the change is `/etc/nginx/www.sokkerpro.com.bak-realizemeeting-20261204-203705`.
- The rate-limit zone and the WebSocket map live in `/etc/nginx/conf.d/realizemeeting.conf`.
- The proxy location sets its own `add_header`, so the site-wide `Permissions-Policy: camera=(), microphone=()` does not apply. Node sends the security headers for this path.

## Parts

| Part | Where | Runs as | Port |
|---|---|---|---|
| Media server (LiveKit SFU) | `livekit/livekit.yaml` | Docker container `calls-livekit` (restart unless-stopped) | 7880 (local only), 7881/tcp and 7882/udp (public, media) |
| Web + API + signaling proxy | `server/server.js` | pm2 `calls-server` | 7890 (local) |
| Captions agent | `agent/transcriber.py` | pm2 `calls-transcriber` | 7891 (local health) |
| Front end | `web/` (Vite + TypeScript) | built into `web/dist`, served by the server | — |

Secrets are in `.env` (mode 600): the LiveKit key and secret, `SONIOX_URL` (EU host) and `SONIOX_API_KEY`. Do not commit them.

## How captions work

1. Someone presses CC. Their browser sets the participant attribute `captions=1` and calls `POST /api/captions`.
2. The server dispatches the `transcriber` agent into the room. The agent joins as a hidden participant (`role=captions`).
3. The agent listens to each microphone separately and runs a voice detector (Silero) on each one. Soniox (`stt-rt-v5`, set by `SONIOX_MODEL` in `.env`; see Latency) is billed for the time a stream is **open**, silence included. So each person's stream:
   - opens only when that person starts talking (the last 0.6 s of audio is held, so the first word isn't lost);
   - closes after 10 seconds without speech (`SONIOX_IDLE_CLOSE_S`);
   - closes within a second when nobody has captions on or the person keeps their voice out.

   Someone who never talks never opens a stream. When a sentence ends, the agent sends `finalize`, so the line closes quickly. To end a stream, it sends an empty **text** frame, which Soniox answers in about 0.1 s; an empty binary frame gets no answer. Each room's log ends with a line like `Soniox streams open 88.8 s (billed)`.
4. Captions go back to the room as data packets on the topic `captions`. Each finished line, in the words as spoken, is appended to `data/transcripts/<room>.jsonl`. The download is that original wording.
5. While captions run, everyone sees a "Captions on" chip. Anyone can keep their voice out (attribute `no_transcribe=1`). When nobody has had captions on for 60 seconds, the agent leaves.

### Translated captions

- Translation is off by default: captions show what was said. Each person can turn it on for themselves under More options › Translate captions (a direct on/off), or in Settings, where they also pick the language. The language starts as their computer's language (`navigator.languages`, else English). Both are stored in the browser (`realize.translate`, `realize.captionLang`). While translation is on and their captions show, the language goes out as the participant attribute `tr`; otherwise `tr` is empty (context cards alone never ask for a translation).
- Soniox translates one way per stream, and a translated stream also returns the spoken words. So for each speaker the agent runs one stream per language that somebody with captions on reads in and that this speaker isn't speaking. The first of those also supplies the original line. When nobody needs a translation, the speaker has one plain stream, as before.
- The speaker's language is what Soniox heard in their last sentence (English until then). Example: an English meeting where some read in Portuguese costs one stream per speaker (into Portuguese), not two; English readers get the spoken words.
- Packets: an original line carries `lang` and `tls`, the languages it is also being translated into. A translated line carries `tl`. The browser shows the translated line in its language, or else the original when that line isn't being translated into its language.
- Soniox translates a phrase only once it has settled, because word order differs between languages. A translation lands about 1 s after the phrase's last word, 2–4 s after its first. So until then, the translated line shows the spoken words as its grey (interim) tail, and the translation replaces them when it lands. A reader of a translation sees words as soon as a reader of the original does (first caption 2.3 s after turning CC on, against 4.4 s without the grey tail). Finalizing on shorter pauses (150 ms) was tested and gained 0–0.4 s, so it wasn't kept.
- Price: Soniox's real-time price (US$0.12/h of open stream) includes translation. Translated text counts as extra output tokens, about US$0.06 more per hour of speech, so roughly US$0.18/h for a translated stream.
- Soniox allows 10 streams open at once per project by default. A speaker needing two languages uses two. Ask Soniox to raise the limit if big multilingual calls come up.

### Delay

- Speech is detected locally within about 0.1 s, and nothing is lost: the last 0.6 s is held and sent with the stream.
- A new Soniox connection takes it about 0.5 s to set up (the network to Soniox is only 6 ms). While captions are on, the agent keeps 2 connections open with no stream started (`SONIOX_SPARES`), and a stream that starts after a pause uses one. They cost nothing. Checked on 4 Dec 2026 with Soniox's usage log (`GET https://api.soniox.com/v1/usage-logs`): a connection held open 70 s and closed without a stream left no entry, and one held 60 s and then used for 5 s of audio was billed 5.0 s, the same as a connection used at once. They do count toward Soniox's connection limit. The log shows `first words … ms after the speech that opened it (ready connection)`.
- After that, the first words take Soniox's own time: about 0.5 to 1 s, depending on the word. Soniox's low-latency endpoint settings were tested and didn't help.
- Model: `.env` sets `SONIOX_MODEL=stt-rt-v5` (since 5 Dec 2026); the code's default is `stt-rt-v6`. Fed in real time on the EU host, v6 shows each word about 0.91 s after it is said and v5 about 0.50–0.55 s, in English and in Portuguese. Same price (about US$ 0.15–0.16/h in the usage log), the same 63 languages, and translation works. On clean test voices both had the same final text; v6 is the newer model and may get more right on real speech, which test voices can't show. `stt-rt-v4`, `stt-rt-preview` and `stt-rt-v3` are aliases of v5. To go back, remove the line and restart `calls-transcriber` with no one in a call.
- Region: since 5 Dec 2026 the agent uses a project in Soniox's EU region: `SONIOX_URL=wss://stt-rt.eu.soniox.com/transcribe-websocket` and that project's `SONIOX_API_KEY` in `.env`. Measured from this server (Germany) on 5 Dec, 4 runs each: opening a connection takes 59 ms there against 348 ms on the US host, and a `finalize` is answered in 29 ms against 128 ms. An EU key only works on the EU hosts (`stt-rt.eu.soniox.com`, `api.eu.soniox.com`, where its usage log is); the US hosts answer it with 401, and the other way round. The old US key is kept in `.env.bak-before-eu`. To go back, put that key in `.env`, remove `SONIOX_URL` (the code defaults to the US host) and restart `calls-transcriber` with no one in a call. Regions are US, EU, Japan and India; there is none in South America. The user's location doesn't matter here, because audio reaches Soniox from this server.
- The API key goes in the `Authorization` header of the connection. From 15 January 2027 Soniox refuses keys sent only in the start request.
- LiveKit's default worker load is the whole machine's CPU. This server is shared, so above 70% the agent stopped taking caption jobs for seconds at a time. The agent counts its own rooms instead (`CAPTIONS_MAX_ROOMS`, default 20).

## Context cards

A short card, like the captions on a TV show, explains a name or term the others say: a company, an acronym, a rare word, or one of the team's own terms. Each person turns it on for themselves with the light bulb in the call bar or in More options (stored as `realize.context`). It is off by default. With `OPENROUTER_API_KEY` in `.env`, a free AI model reads the conversation, picks the term and explains it (`server/context-ai.js`); without it, Wikidata does (`server/context.js`). The server log says which at start: `context cards: AI (…)` or `context cards: Wikidata (…)`.

- **Transcription.** Cards read the same lines as captions, so turning them on sets the attribute `ctx=1`, and the agent transcribes when anyone has `captions=1` or `ctx=1`. Everyone sees the "being transcribed" notice, as with captions. Cards alone cost the same Soniox time as captions, and no translation.
- **Which words** (`server/context.js`, `extract`). With the AI on, these rules only decide whether a line is worth asking about: a line with no candidate costs no AI request. Only finished lines from other people, as spoken; never your own, except while you're alone in the call (trying it out), when your words make cards marked "You mentioned". A line gives at most 4 candidates, best first:
  1. glossary terms and their aliases (plurals too);
  2. acronyms (2–6 capitals, not a common word);
  3. capitalised names (up to 5 words, joined by de/do/of/von…, not by "and"). A single word must be rare (not in the language's 5,000 commonest), and a name at the start of a sentence counts only when it's clearly one;
  4. rare lowercase words (outside the 25,000 commonest in the spoken language and the 10,000 commonest in English).

  People in the call are never carded. The word lists are the top 40,000 words per language from wordfreq (`server/context/freq/`: en, pt, es, fr, de, it, nl; data CC BY-SA 4.0). In other languages only the glossary, acronyms and names apply.
- **What the card says.** The glossary entry when there is one, in the reader's language if it has it, else English. Then, with the AI on, a card it already wrote for one of the terms (see below), else the AI's pick. Without the AI, Wikidata: the search ranks the meanings, and `pickMeaning` keeps one only when its name is the word exactly. A match through another of its names (an alias or a surname) also needs a company, product or place type meaning ("Bayton" is not the botanist Ross Bayton). Villages, people, songs, genes and the like are refused. When a meaning shares words with the conversation, the glossary or "About your company", that one wins. Otherwise the card needs a business type meaning (company, league, country, concept…) that is the word's first meaning, or a word with at most two meanings. "SBC" (a church, a bus company, a computer…) and "Sigma" (a town, a guitar brand, an alga…) get no card: a wrong card is worse than none, and terms like these belong in the glossary. An acronym right before a name stays part of it ("SBC Summit", "Banco BMG"). "More" adds the opening of the Wikipedia article, in the reader's language when there is one, with a link.
- **The AI** (`server/context-ai.js`, OpenRouter). Model `nvidia/nemotron-3.5-lightning:free` with thinking off (about 1 s), and `google/gemma-4-31b-it:free` as OpenRouter's fallback when it is busy (Gemma alone is often full: its free pool at Google is shared by everyone on OpenRouter). `CONTEXT_AI_MODEL` and `CONTEXT_AI_FALLBACKS` (comma-separated) change them. Measured 05/12 on real lines: SBC Summit, SiGMA, GGR, KYC and Malta right; a big model (Nemotron Ultra) was slower and made up more.
  - It gets the last 4 new lines, the 3 before them, who is in the call, the terms already shown, "About your company" and the glossary's terms. It picks at most one term, which must appear in what was said, and writes the title, a line of at most 12 words and 2 sentences for "More", in the reader's language. It answers nothing when unsure, never cards people in the call, famous things or everyday words, and never writes dates or numbers, which go out of date.
  - **One-word names get a second check.** Small models make up what an unknown name is from the conversation around it: "Beighton" (a misheard "Betano") became "a betting technology company" in a betting talk. So a single word with a capital letter that isn't an all-caps acronym gets a second, short question with no conversation: "is this claim about this name right?". Without the context it rejects misheard and made-up names (Beighton, Bateno, Kravenly) and keeps real ones (SiGMA). It costs one more request.
  - **Saved cards.** Every card that passes is saved by term and reader language in `data/context-ai-cards.json` (180 days, at most 3,000). A term that comes up again, in any call, gets the saved card with no request.
  - **Limits.** OpenRouter's free models allow 20 requests a minute and 50 a day per account (1,000 a day once the account has bought US$10 of credits, which free models don't spend). The server keeps to `CONTEXT_AI_RPM` (18) and `CONTEXT_AI_DAILY` (45) and counts in `data/context-ai-usage.json`. If OpenRouter answers 429 it waits 30 s, or until 00:00 UTC for the daily limit. A clicked word is explained by the AI too, even a well-known one.
  - **Privacy.** With cards on, the call's recent lines go to OpenRouter and to whoever runs the free model (Nvidia, Google), only while someone in the call has cards on. Requests carry no site name or referer.
- **When it shows** (`web/src/ctxcard.ts`). The browser collects finished lines and asks `/api/context/scan` once there is room for a card: none showing, the 20 s after the last one over, and at least 20 s since the last look that cost an AI request. Lines over 40 s old are dropped. One card at a time, top right of the stage. It stays 10–20 s depending on its length, waits while the pointer or focus is on it, and stays put once "More" is open. After it closes, 20 s pass before the next one. Each term shows once per call. "I know this" hides a term for good in that browser (`realize.ctxKnown`). Clicking any word in the captions looks it up right away; it takes the whole name around it ("Banco" → "Banco do Brasil").
- **Glossary page:** `/realizemeeting/glossary`, linked from the top bar and from More options in a call. Anyone signed in can edit it. It holds up to 500 terms, each with a label, aliases, an explanation and an optional English version, plus one line "About your company" that helps pick meanings. The card's preview updates as you type.
- **Wikimedia limits.** Without contact details in the User-Agent, Wikimedia allows about 10 requests a minute, and the server keeps to 8. With a contact (`CONTEXT_UA_CONTACT` in `.env`, an email or URL), the limit is 200/min and the server uses 150 (`CONTEXT_WIKI_RPM` overrides it). Past the limit a card simply doesn't come; the term can come up again later. Answers are cached for 7 days (misses for 1 day) in `data/context-cache.json`, so repeated terms cost nothing.
- **API** (JSON, a call token for the first three):
  - `POST /api/context/scan {lines, earlier, lang, to, names, seen}` (lines: `{who, text}`, the newest 4 and the 3 before) returns the next card, `null`, or `busy`; `asked: true` when it cost an AI request.
  - `POST /api/context/terms {text, lang, names}` returns the candidates.
  - `POST /api/context/card {text, kind, lang, to, around}`, or `{word: true, text, line, …}` for a clicked word, returns a card, `null`, or `busy`.
  - `POST /api/context/more {id, to}` returns the article opening.
  - `GET /api/glossary`, `POST /api/glossary`, `POST /api/glossary/delete {term}` and `POST /api/glossary/about {about}` manage the glossary.

## Other data

- Chat: `data/chat/<room>.jsonl`. The server stores each message, then relays it to the room.
- Spaces (persistent community rooms): `data/spaces.json`. The slugs `glossary`, `login` and `logout` are reserved for pages.
- Context cards: `data/glossary.json`, `data/context-profile.json` (About your company), `data/context-cache.json` (Wikidata and Wikipedia answers), `data/context-ai-cards.json` (cards the AI wrote) and `data/context-ai-usage.json` (AI requests today).

## Common tasks

Rebuild the front end:

```bash
cd /root/pro/calls/web && npm run build
```

Restart the server and the agent:

```bash
pm2 restart calls-server calls-transcriber
```

Run the end-to-end test (two headless browsers with fake mic and camera). With `REALIZE_PW` it signs in through the password screen. Without it, it uses a session made from the server's own secret, which only works on this server:

```bash
cd /root/pro/calls/test && node e2e.mjs
```

Translated captions (Alice reads Portuguese, Bob English, Carol as spoken, then Spanish), and the first words after long pauses:

```bash
cd /root/pro/calls/test && node translate.mjs && node pause-latency.mjs
```

Context cards: the word picking and the Wikidata lookups (`context-unit.mjs`), the AI module against a fake OpenRouter (`context-ai-unit.mjs`, no requests), then a real call where Ana talks and Bruno has cards on (`context-e2e.mjs`). The call test adds the term "Green Plan" to the glossary and removes it at the end. With the AI on, the two call tests spend about 3 to 6 of the day's 50 free requests, and their cards end up in `data/context-ai-cards.json`. `BASE=http://localhost:<port>/realizemeeting` points them at a test copy of the server:

```bash
cd /root/pro/calls/test && node context-unit.mjs && node context-ai-unit.mjs && node context-e2e.mjs && node context-solo.mjs
```

## Not done yet

- The media ports 7881/tcp and 7882/udp must be reachable from the internet.
- No TURN server yet, so very strict networks may fail.
- No user accounts.

## Meeting codes (since 07/12/2026)

The site no longer starts rooms: "New meeting" and "Create a space" are gone, and `/api/join` answers
`404 unknown_room` for any code that is not in `data/meetings.json` (existing spaces in `data/spaces.json` still open).
Codes are made in the SokkerPRO admin (bot1 on the monstrão, sidebar › Realize, `RealizeController.php`):

- `GET /realizemeeting/api/admin/meetings` lists, `POST .../meetings` `{note}` makes one, `POST .../meetings/delete` `{code}` removes one.
- Auth: `Authorization: Bearer <key>`. Only `REALIZE_ADMIN_KEY_SHA256` is in our `.env`; the key itself is `REALIZE_ADMIN_KEY` in bot1's `.env`.
- nginx (`snippets/realizemeeting.conf`) lets only 116.202.164.182 and 127.0.0.1 reach `/realizemeeting/api/admin/`. bot1 calls the origin
  directly (`REALIZE_ORIGIN_IP`, curl resolve), not through Cloudflare.
- Tests that use a random room (`e2e.mjs`, `translate.mjs`, …) need that room in `data/meetings.json` first, e.g.
  `{"e2e-abcd-test": {"created": 0, "note": "test"}}`, removed afterwards. `REALIZE_ALLOW_SPACES=1` brings space creation back.
