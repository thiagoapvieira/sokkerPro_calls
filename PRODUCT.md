# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + TypeScript with no UI framework (the user's choice), using `livekit-client` with a custom UI (no LiveKit prebuilt components or styles). Built to `web/dist` and served by the Node server in `server/`. The back end is already built: a LiveKit SFU in Docker, a Node server for tokens, captions and transcripts (same origin, with signaling proxied at `/lk`), and a Python captions agent that uses Soniox.

## Users

People who speak English and join calls from a browser. The user picks what they want to do; there are two jobs:

- **Meetings:** someone opens a room, shares the link, and 2 to about 15 people talk for a set time. Mostly on desktop, usually for work.
- **Community:** groups that keep coming back to the same rooms, with people dropping in and out and chatting. Casual use, and more of it on phones.

## Product Purpose

Calls with video, audio and screen sharing, delivered without noticeable delay, plus text chat. Live captions and a saved transcript are available when someone turns them on. Success means a call that starts from one link with nothing to install, media that never stutters, and captions that appear while people are still talking.

## Positioning

Captions are opt-in and visible to everyone. Transcription only runs while at least one person has captions on. Everyone in the room can see when it is running, anyone can exclude their own voice, and only speech is sent for transcription (silence is cut before it leaves the server).

## Operating Context

- Joined in the browser from a shared link or a room code.
- Before joining, people check their camera and mic on a pre-join screen.
- During the call, people speak, share their screen, chat, and turn captions on and off.
- After a meeting, the transcript is downloaded as text.

## Capabilities and Constraints

- Media goes from the browser straight to the server: UDP 7882, with TCP 7881 as the fallback.
- No TURN server yet, so very strict corporate networks may fail.
- Captions are English only, using the Soniox `stt-rt-v6` model.
- Each microphone is transcribed separately, so every caption line carries the speaker's name.
- There are no user accounts: people type a display name.
- Transcripts are stored per room name in `data/transcripts/<room>.jsonl`.
- The public domain and HTTPS are undecided, and HTTPS is required for camera and mic access outside localhost.
- Still to be designed: persistent community rooms and their chat history (no storage for them yet).

## Brand Commitments

- Name: **realize**, with the descriptor "meetings and chat".
- Logo: the RealizeGreen mark (a circle cut by diagonal slashes) and the REALIZEGREEN wordmark, in light grey on a transparent background, meant for dark grounds. File: `web/brand-src/realizegreen_logo.png` (1113×647), from realizegreen.net.
- Visual standard (the user's choice, 04/12/2026): inspired by discord.com, never a clone. Outside the call a starry indigo night with wide heavy caps for the big headlines; inside panels and the call the familiar dark app greys. Spaces are a Discord-style list (In use / Quiet) on a vivid plate. realize keeps its own mark and green (join, live, focus); no Discord logo, mascot, fonts or blurple. A game-console home row was tried the same day and rejected by the owner ("achei horrível"); a handwritten headline was asked for and then dropped.
- The parent brand's site (realizegreen.net) uses near-black grounds, emerald greens (#10b981, #34d399, #059669), a sky blue (#0ea5e9), and Poppins and Inter. This is evidence of the parent brand, not a binding rule for this product.

## Evidence on Hand

- The logo file above.
- No customers, testimonials, metrics or pricing exist. Do not invent them.

## Product Principles

1. The call comes first: nothing (captions, chat, effects) may add delay to audio or video.
2. Transcription is never silent: if anyone's voice is being transcribed, everyone can see it and can opt out.
3. One link, no install, no account to start talking.
4. Meetings and hangouts share one product: the same room works for a scheduled meeting and a casual drop-in.

## Accessibility & Inclusion

Live captions are an accessibility feature in their own right. Captions must be readable over any video, and the in-call controls must work fully from the keyboard and with a screen reader.
