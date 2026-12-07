---
name: realize
description: Meetings and chat. A starry indigo night outside the call, familiar dark app greys inside it, realize green for join, live and focus.
colors:
  night-0: "#070823"
  night-1: "#0d0f45"
  night-2: "#161a78"
  night-3: "#1d2391"
  sky-ink: "#ffffff"
  sky-ink-2: "#c9ccf4"
  sky-ink-3: "#a2a7e4"
  sky-line: "rgba(255, 255, 255, 0.16)"
  sky-field: "#080a2e"
  sky-pill: "#1c1f5a"
  sky-pill-hover: "#262a70"
  app-0: "#111214"
  app-1: "#1e1f22"
  app-2: "#2b2d31"
  app-3: "#313338"
  app-4: "#383a40"
  app-5: "#4e5058"
  hover: "rgba(78, 80, 88, 0.3)"
  ink: "#f2f3f5"
  ink-2: "#b5bac1"
  ink-3: "#949ba4"
  message-ink: "#dbdee1"
  line: "rgba(255, 255, 255, 0.07)"
  line-2: "#4e5058"
  stage: "#000000"
  green: "#34d399"
  green-hover: "#6ee7b7"
  green-deep: "#047857"
  green-tint: "rgba(52, 211, 153, 0.14)"
  green-ink: "#04231a"
  white-ink: "#0b0c24"
  red: "#da373c"
  red-hover: "#e5484d"
  error: "#fa777c"
  hand: "#f0b232"
typography:
  display:
    fontFamily: "Unbounded, Inter, system-ui, sans-serif"
    fontSize: "clamp(34px, 3.6vw, 52px)"
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: "-0.01em"
  display-leave:
    fontFamily: "Unbounded, Inter, system-ui, sans-serif"
    fontSize: "clamp(34px, 5vw, 60px)"
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: "-0.01em"
  display-room:
    fontFamily: "Unbounded, Inter, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.01em"
  wordmark:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    letterSpacing: "-0.02em"
  title-dialog:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: "24px"
  title-panel:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "20px"
  lede:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'cv11', 'ss01'"
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: "16px"
    letterSpacing: "0.02em"
  caption:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: "31px"
  caption-spoken:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "21px"
rounded:
  menu-item: "4px"
  tag: "6px"
  md: "8px"
  btn: "10px"
  lg: "12px"
  icon-square: "15px"
  hero: "16px"
  frame: "32px"
  plate: "40px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  gutter: "40px"
  column-gap: "64px"
components:
  button-white:
    backgroundColor: "#ffffff"
    textColor: "{colors.white-ink}"
    rounded: "{rounded.hero}"
    height: "56px"
    padding: "0 26px 0 22px"
  button-white-hover:
    textColor: "{colors.green-deep}"
  button-primary:
    backgroundColor: "{colors.green}"
    textColor: "{colors.green-ink}"
    rounded: "{rounded.btn}"
    height: "44px"
    padding: "0 18px"
  button-primary-hover:
    backgroundColor: "{colors.green-hover}"
  button-primary-disabled:
    backgroundColor: "{colors.app-4}"
    textColor: "{colors.ink-3}"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.green}"
    rounded: "{rounded.btn}"
    padding: "0 12px"
  button-text-hover:
    backgroundColor: "{colors.green-tint}"
  button-outline:
    backgroundColor: "{colors.app-5}"
    textColor: "#ffffff"
    rounded: "{rounded.btn}"
    height: "44px"
  button-outline-sky:
    backgroundColor: "{colors.sky-pill}"
    textColor: "#ffffff"
    rounded: "{rounded.btn}"
  button-outline-sky-hover:
    backgroundColor: "{colors.sky-pill-hover}"
  field:
    backgroundColor: "{colors.app-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 12px"
  field-sky:
    backgroundColor: "{colors.sky-field}"
    textColor: "{colors.sky-ink}"
    rounded: "{rounded.md}"
    height: "44px"
  join-bar:
    backgroundColor: "{colors.sky-field}"
    rounded: "{rounded.hero}"
    height: "56px"
    padding: "6px 6px 6px 4px"
  spaces-panel:
    backgroundColor: "{colors.app-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.hero}"
  space-row-hover:
    backgroundColor: "{colors.hover}"
    rounded: "{rounded.md}"
    height: "56px"
  space-join-chip:
    backgroundColor: "{colors.green}"
    textColor: "{colors.green-ink}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  control-round:
    backgroundColor: "{colors.app-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "52px"
  control-round-hover:
    backgroundColor: "{colors.app-4}"
  control-round-off:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
  control-round-on:
    backgroundColor: "{colors.green}"
    textColor: "{colors.green-ink}"
  control-leave:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    height: "52px"
    width: "68px"
  tile:
    backgroundColor: "{colors.app-1}"
    rounded: "{rounded.md}"
  name-tag:
    backgroundColor: "rgba(0, 0, 0, 0.6)"
    textColor: "#ffffff"
    rounded: "{rounded.tag}"
    padding: "3px 8px"
  panel:
    backgroundColor: "{colors.app-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    width: "360px"
  menu:
    backgroundColor: "{colors.app-0}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "6px 8px"
  menu-item-hover:
    backgroundColor: "{colors.green-deep}"
    textColor: "#ffffff"
    rounded: "{rounded.menu-item}"
    height: "40px"
  dialog:
    backgroundColor: "{colors.app-3}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    width: "min(520px, calc(100vw - 32px))"
  captions-dialog:
    backgroundColor: "{colors.app-3}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    width: "min(560px, calc(100vw - 32px))"
  caption-conversation:
    backgroundColor: "rgba(17, 18, 20, 0.92)"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    padding: "12px 20px 14px"
  captions-divider:
    backgroundColor: "rgba(255, 255, 255, 0.3)"
    rounded: "2px"
    width: "44px"
    height: "4px"
  captions-divider-active:
    backgroundColor: "{colors.green}"
    width: "72px"
  feature-showcase:
    backgroundColor: "{colors.app-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.hero}"
  showcase-tab-selected:
    backgroundColor: "{colors.app-4}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
  tooltip:
    backgroundColor: "{colors.app-0}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  password-card:
    backgroundColor: "{colors.app-3}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "32px"
    width: "480px"
---

# Design System: realize

## Overview

**Creative North Star: "Night Sky, App Light"**

realize is a Discord for calls, built by inspiration and never by copying. Two grounds carry the whole product. Outside the call (home, pre-join, the leave screen and the server-rendered password screen) you stand under a night sky: deep indigo at the top, bluer toward the bottom, with sparse square stars and a few plus sparkles. There the big moments speak in wide, heavy uppercase. Inside anything you work in (the feature showcase, side panels, menus, dialogs, the call itself) the familiar dark app greys take over, set in friendly Inter, with 8px corners and quiet tonal steps.

Convention is the commitment. The craft bar is Discord's: the in-use / quiet list, the icon that squares off under the pointer, the black voice-view stage with rounded tiles, name tags and round controls, the red hang-up. realize keeps its own mark and its own green, and green carries one meaning everywhere: join, live, on, focus. A vivid green plate inside a translucent frame is the one decorative device, and it always holds real product, never an illustration: on the home, a working miniature of the app built from the same parts as the call (the feature showcase); on pre-join, your camera.

Density is generous under the sky (40px gutters, 64px column gap, 56px hero controls) and tight in the call (8px tile gutters, 52px round controls), where the faces and the shared screen are the product.

**Key Characteristics:**
- Two grounds: night sky outside the call, app greys inside panels and the call.
- Unbounded 800 uppercase only for page headlines; Inter everywhere else.
- A green radial plate in a 20px translucent frame holds the home's feature showcase and the pre-join camera.
- realize green (#34d399) means join, live, on and focus, and nothing else.
- Controls on the sky are opaque; stars never show through a field or a pill.
- Live captions are a running conversation, one paragraph per turn, so a long or paused train of thought reads whole without opening the transcript. With translation on, each sentence is a pair: the words as spoken on top, small and grey, and the translation under them.

## Colors

An indigo night and a set of neutral app greys, joined by one emerald green and a red reserved for leaving and "off".

### Primary
- **realize Green** (#34d399): Join, create and primary buttons inside the app, the live dot on a space in use, the speaking ring, the focus ring, the caret, the checked checkbox, "on" controls (captions on), text buttons. Text set on it is Green Ink (#04231a).
- **Spring Green** (#6ee7b7): hover for anything filled with realize Green; the bright core of the plate gradient.
- **Deep Emerald** (#047857): menu item hover and focus fill (white text on it); the hover text colour of the white button.
- **Green Wash** (rgba(52, 211, 153, 0.14)): text-button hover, active panel toggle, the "captions are running" lead in panels.

### Secondary
- **Hang-up Red** (#da373c, hover #e5484d): the leave button, a muted mic or camera ("off" controls), and nothing decorative.
- **Soft Alarm** (#fa777c): field error rings and error text.
- **Raised-hand Amber** (#f0b232): the raised-hand badge and person-list icon only.

### Neutral: the night (outside the call)
- **Midnight** (#070823): top of the sky, page background colour, theme-color.
- **Deep Indigo** (#0d0f45) and **Indigo** (#161a78): the middle stops of the sky gradient (34%, 74%).
- **Horizon Indigo** (#1d2391): bottom of the sky, lifted by a soft violet glow rising from below.
- **Starlight** (#ffffff), **Lavender Ink** (#c9ccf4), **Dusk Ink** (#a2a7e4): text, secondary text (clock, lede notes, "who's here"), placeholders and field icons on the sky.
- **Sky Line** (rgba(255, 255, 255, 0.16)): 1px inset outline of fields and pills on the sky; 0.32 white on hover.
- **Night Field** (#080a2e): opaque fill of every field on the sky (code field, device selects).
- **Night Pill** (#1c1f5a, hover #262a70): opaque fill of secondary buttons on the sky (Sign out, Rejoin, disabled Join).

### Neutral: the app (inside panels and the call)
- **Abyss** (#111214): menus, tooltips, toasts, notices, the screen-share tile, the camera preview well.
- **Well** (#1e1f22): fields inside panels and dialogs; the base the camera-off tile tint mixes into.
- **Panel** (#2b2d31): the feature showcase (and the Spaces panel when it returns), side panels, idle round controls.
- **Dialog** (#313338): the settings dialog and the password card.
- **Raised** (#383a40) and **Slate** (#4e5058): disabled buttons, chat composer, grey outline buttons, quiet Open chips, hover borders.
- **Snow Ink** (#f2f3f5), **Mist Ink** (#b5bac1), **Fog Ink** (#949ba4): primary, secondary and tertiary text in the app; chat text is #dbdee1.
- **Hairline** (rgba(255, 255, 255, 0.07)): dividers. **Hover Wash** (rgba(78, 80, 88, 0.3)): row hover.
- **Stage Black** (#000000): the call's stage and bar.

### Identity colours (data, not decoration)
- **Speaker palette** (#6cb4ff, #ff7aa8, #c49bff, #ff9e64, #949cf7, #e0b07a, #7cc4d4): handed out per call in join order so two people never share one; used for avatars, the caption name dot, transcript names and the camera-off tile tint.
- **Space covers** (#1f4e8c, #7a1f3d, #5b2a86, #8a3b12, #0e4f63, #2f3f8f, #6b5410, #7b2a6b): deep fields that carry a white letter; a space keeps its cover everywhere (picked from its slug). No greens in either set: green means "on".

### Named Rules
**The One Meaning Rule.** Green means join, live, on or focus. A space cover, a speaker colour or a decoration is never green.

**The Opaque Sky Rule.** Every field, pill and control set on the night sky has an opaque fill (#080a2e or #1c1f5a). Stars never show through a control.

**The Two Grounds Rule.** Night-sky tokens live outside the call; app-grey tokens live in panels, menus, dialogs and the call. A panel on the sky (the showcase, the password card) is an app-grey object floating on the night, never sky-tinted.

## Typography

**Display Font:** Unbounded 800 (with Inter, system-ui)
**Body Font:** Inter variable 100–900 (with system-ui, -apple-system, Segoe UI, Roboto), features cv11 and ss01
**Label/Mono Font:** none; tabular figures (`font-variant-numeric: tabular-nums`) for clocks, timers, codes and counts

**Character:** a wide, heavy display face in the spirit of Discord's headlines, used only for the big moment of a night page, beside a calm, legible UI sans that does every other job. Both are self-hosted.

### Hierarchy
- **Display** (Unbounded 800, clamp(34px, 3.6vw, 52px), 1.04, uppercase, -0.01em, balanced): the home headline, about four lines, max 13em; 30px on phones.
- **Display, leave screen** (Unbounded 800, clamp(34px, 5vw, 60px), 1.04, uppercase): centred in a pocket of clear sky.
- **Display, room** (Unbounded 800, 40px, 1.06, uppercase): the pre-join title ("Ready to join?" or the space name); 28px on phones.
- **Wordmark** (Inter 800, 22px, -0.02em): "realize" beside the mark, with "meetings and chat" in 15px Lavender Ink after a 1px divider.
- **Title, dialog** (Inter 700, 20px/24px): the settings dialog; the password card uses 24px/30px.
- **Title, panel** (Inter 700, 16px/20px; 17px/22px for the Spaces header): side panels, the showcase caption and the Spaces panel.
- **Lede** (Inter 400, 19px, 1.55, max 34em): the home lede; 16px on phones.
- **Body** (Inter 400, 15px, 1.5): everything else; chat at 15px/1.4; inputs at 16px so phones do not zoom.
- **Label** (Inter 700, 12px/16px, 0.02em, uppercase): functional group headers only: "IN USE — n" / "QUIET — n", "In the call · n", dialog field labels, "New space", "Password".
- **Buttons** (Inter 600, 15px; 17px on the hero; 14px in compact rows).

### Named Rules
**The Headline-Only Display Rule.** Unbounded 800 uppercase is reserved for one page headline per night page (home, pre-join, leave). Panel titles, dialog titles, the password card title, buttons and labels are Inter. Never set Unbounded below 28px or in mixed case.

**The No Hand Rule.** No handwritten, script or marker headline. It was asked for and dropped.

## Layout

Night pages share an 80px top bar (34px mark, wordmark, descriptor, clock, Sign out pill) with 40px side gutters.

- **Home:** a two-column grid, flexible hero beside a 540px plate column, 64px gap, max width 1300px, vertically centred in the viewport. Hero: headline, lede, then a row with the white New meeting button (56px) beside the dark join bar (56px, max 360px), then the captions note. The plate column holds the feature showcase (since 05/12/2026; the Spaces list is off the home for now and comes back by setting `SHOW_SPACES` in `home.ts`).
- **Pre-join:** a 740px preview column beside a 380px ready column, 64px gap. The preview sits on the plate (or the space-hue plate) with device selects beneath; the ready column holds the room title, who's here, name field, the exclude-my-voice checkbox, a full-width Join now and the room code with Copy link.
- **Call:** a fixed full-screen grid: stage over an 88px bar, with an optional 360px side panel on the right. Tiles are sized by script, 8px apart, centred; when captions are on the stage reserves a band at the bottom, the full width of the stage, and tiles sit just above it. Since 05/12/2026 the video starts small: the band takes 50% of the stage height (56% with translation), on desktop and phones alike. A divider on the band's top edge lets each person change the split: the band then takes their share of the stage (at least 112px, 156px with translation; at most the stage minus 170px, 150px on phones), remembered on the device, and a double-click goes back to the default. Moving it only changes the band's height, never its width. Screen share puts the shared screen beside a 248px strip of tiles.
- **Leave screen:** centred column under the sky, 28px gaps.
- **Password screen:** top bar plus one 480px card centred in the sky.

Spacing steps observed: 4, 8, 12, 16, 24, 40, 64px.

### Breakpoints
- **≤1100px:** home and pre-join collapse to one centred column (max 680px); the plate drops its min-height and pads 32px; the ready column centres.
- **≤860px:** the in-call bar hides the room code; side panels become a full-screen sheet above the bar.
- **≤640px:** 64px top bar with 16px gutters, clock and descriptor hidden; headline 30px; hero buttons full width; plate pads 12px with 24px corners and no frame ring; device selects hidden; preview goes portrait (4:5) but never pushes Join below the fold; bar 80px with 48px controls, desktop-only controls move into the More menu; quiet spaces lose their Open chip; captions drop to 17px/24px (spoken words 13px) and the speaker's name sits on its own row above their words.
- **hover: none:** tooltips are suppressed and quiet Open chips stay visible.

## Elevation & Depth

Depth is mostly tonal: Abyss below Well below Panel below Dialog, with black for the stage. Shadows exist only where something floats over a different ground: panels on the plate, the plate on the sky, popovers over video.

### Shadow Vocabulary
- **Plate frame** (`box-shadow: 0 0 0 20px rgba(255, 255, 255, 0.07), 0 30px 60px rgba(3, 4, 30, 0.45)`): the translucent 20px ring and drop under the home plate and the pre-join frame.
- **Panel on plate** (`box-shadow: 0 18px 40px rgba(0, 0, 0, 0.38)`): the feature showcase and the camera preview inside the plate.
- **Header rule** (`box-shadow: 0 1px 0 rgba(4,4,5,0.2), 0 1.5px 0 rgba(6,6,7,0.05), 0 2px 0 rgba(4,4,5,0.05)`): the thin shaded edge under panel headers and toolbars instead of a border.
- **Pop** (`box-shadow: 0 8px 16px rgba(0, 0, 0, 0.24), 0 0 0 1px rgba(255, 255, 255, 0.04)`): tooltips, toasts, the transcription chip, notices.
- **Menu** (`box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.04)`).
- **Dialog** (`box-shadow: 0 16px 48px rgba(0, 0, 0, 0.6)`), over a 75% black backdrop.
- **White lift** (`box-shadow: 0 10px 20px rgba(0, 0, 0, 0.3)`): the white button on hover only.

### Named Rules
**The Framed Plate Rule.** The green plate always wears its 20px translucent frame on desktop and always holds a real app surface. The frame is dropped below 640px, where the plate tightens.

**The Night Lives Outside Rule.** The sky (gradient, violet glow, stars) is a fixed layer behind night pages only. The call is black; panels are grey; the sky never appears inside the call.

## Shapes

Corners are soft and friendly, scaled to the object: 4px menu items, 6px name tags, 8px for fields, panels, tiles, rows, tooltips and the speaking ring, 10px buttons, 12px dialogs, the captions conversation, password card and compact pills, 16px hero buttons, the join bar and panels on the plate, 32px the pre-join frame, 40px the home plate. Round controls and badges are full circles; the leave button is a 68×52 capsule; the transcription chip is a full pill.

A space's letter icon is a 44px circle that becomes a 15px-radius rounded square under the pointer or focus (220ms); the pre-join title icon is that rounded square (18px radius, 56px). Stars are small squares and plus sparkles, never circles or glows. Borders are inset box-shadows (1px at rest, 2px on focus or error), never outlines.

## Components

### Buttons
Friendly, heavy-ish (600), and few per screen.
- **Shape:** gently rounded (10px), 44px tall by default; 56px with 16px corners in the home hero, 52px with 14px corners on the leave screen.
- **White** (#ffffff, ink #0b0c24): the one big action on a night page (New meeting; Return to home on the leave screen). Hover turns the label Deep Emerald and lifts it with a soft shadow.
- **Primary green** (#34d399, ink #04231a): join, create and primary actions in the app (Join in the join bar, Join now, Create space, Turn on captions, Continue on the password card). Hover #6ee7b7; disabled Raised (#383a40) with Fog Ink.
- **Text green:** transparent with green label (Copy link, Copy joining info, Download transcript, Try again); Green Wash on hover.
- **Grey outline:** Slate fill (#4e5058) with white label inside the app (Download, Translate, Turn off captions); on the sky it becomes the opaque Night Pill with a 1px Sky Line ring (Rejoin, Sign out).
- **Press:** 1px downward nudge.

### Inputs / Fields
- **Style:** 44px, 8px corners, 12px padding, leading icon in Fog Ink. In the app the fill is Well (#1e1f22); on the sky it is opaque Night Field (#080a2e) with a 1px Sky Line ring.
- **Hover:** 1px ring (Slate in the app, 32% white on the sky).
- **Focus:** 2px inset realize Green ring; the leading icon turns green; caret is green.
- **Error:** 2px inset Soft Alarm ring plus a 14px message below.
- **Join bar:** one 56px dark field with its green Join button inside it (16px outer corners, 11px button corners).
- **Selects:** settings selects carry an authored chevron SVG; device selects on pre-join are 40px opaque Night Field pills with an icon.
- **Checkbox:** 20px, 6px corners, 2px ring; checked fills green with a dark tick.

### Navigation
- **Top bar:** mark (the owner's brand-kit icon from 04/12/2026: a winking speech bubble with a camera, indigo to mint, shown as drawn at 34px with 8px corners; 30px on phones; favicon, touch icon and the password screen use the same kit) + "realize" wordmark + descriptor; right side the clock in tabular figures and an opaque Sign out pill. On phones only the mark, wordmark and Sign out remain.

### Feature showcase (home, signature)
Since 05/12/2026 (owner's request) the home plate shows what a call can do instead of the Spaces list: a Panel-grey app window (16px corners, panel-on-plate shadow) that plays three short scenes, drawn with the same parts as the real call so it reads as product, not illustration.
- **Tabs:** a row of three 40px tabs (Inter 600 14px, Mist Ink; the chosen one in Raised grey with Ink text and a green icon) and a 40px pause button at the end. While the showcase moves on by itself, a 3px green bar along the bottom of the chosen tab shows how far the scene has played.
- **Scene well:** black, 12px corners, 4:3 (16:10 at ≤1100px, about square on phones), the three scenes in it:
  1. **Captions:** Maya's tile (her pink at 30% over Well, speaking ring while she talks) with a "Reading in [flag] Русский" pill top-right, and under it the real caption box: her Spanish words type in, three dots wait, the translation lands in Russian, then switches to Croatian and English with the pill (owner's pick, 05/12/2026; no Portuguese).
  2. **Screen share:** a three-tile grid over a row of round controls; a white pointer clicks Share (it turns green), the grid crossfades into "You're presenting" with a light slide of six indigo bars beside a 64px strip of tiles, the bars grow, and the pointer settles on the tallest one, which turns green under a "+53%" tip.
  3. **Chat:** two chat panes side by side (stacked on phones), Maya in São Paulo and Kenji in Tokyo. A message typed in one shows up in both in the same frame, each copy lit by a green wash and edge that fade over 1.1s.
- **Caption:** under the well, the scene's title (Inter 700 16px) and one sentence (14px Mist Ink), held at a fixed height so the plate never jumps between scenes.
- **Behaviour:** about 9s per scene, then the next. Pointer or keyboard focus on it holds the last frame instead of moving on; picking a tab (click or arrow keys) stops the rotation and replays that scene; the pause button freezes everything. Nothing draws while it is off screen or the tab is hidden. Reduced motion shows each scene's finished frame, still, with no rotation and no pause button. The scenes are aria-hidden; the tab names and the caption carry the meaning.

### Spaces panel (off the home since 05/12/2026)
A Discord-style list floating on the green plate. Kept in `home.ts` behind `SHOW_SPACES = false`; space pages still open from their links.
- **Panel:** Panel grey (#2b2d31), 16px corners, header "# Spaces" (Inter 700 17px) with a Fog Ink subtitle, then a scrolling list, then a fixed Create a space row above a hairline.
- **Groups:** "IN USE — n" first, then "QUIET — n", as 12px uppercase labels.
- **Row:** 56px, 8px corners, Hover Wash on hover/focus. 44px circle icon in the space's cover colour with a white letter; it squares off to 15px radius on hover. A space in use carries a 16px green live dot at the icon's corner (3px ring in the panel colour) and a green 32px Join chip; the line below reads "n in now · names".
- **Quiet rows:** icon desaturated (saturate 0.55, brightness 0.8), name in Mist Ink; on hover the icon regains full colour, the name brightens and a grey Open chip fades in.
- **Create a space:** a 44px circle with a green plus that turns into a green rounded square on hover; opens an inline form (label, field, Create space + Cancel).
- **Transition:** the pressed space's icon travels to the pre-join title via a view transition (480ms).

### Plate and pre-join frame (signature)
- **Plate:** radial gradient anchored bottom-right (#6ee7b7 → #34d399 → #10b981 → #0b7a6b → #1b2f86), 40px corners, 48px padding, 20px translucent frame ring.
- **Pre-join frame:** the same plate at 32px corners and 24px padding around a 16:9 camera well (Abyss, 16px corners). For a space's room the plate takes the space's cover hue, lightened toward white at the bottom-right corner. Over the camera: a name tag top-left, a live mic meter pill (three green bars) bottom-left (top-right on phones, clear of the toggles), and three 56px round toggles centred at the bottom: microphone and camera (translucent Panel grey, red when off) and captions (crossed captions icon when off, green with Green Ink icon when on, plus a 22×16 flag badge at its lower right when translating). The captions toggle opens the Captions dialog.

### Captions dialog (pre-join)
A 560px Dialog-grey modal (a bottom sheet on phones, rising 40px) where you decide captions before joining; the choice is stored on the device and applied as you enter the call.
- **Demo first:** a black 246px well (200px on phones) with a miniature tile, Maya in the pink speaker colour with her name tag, and under it the real caption box styling. Her sentence types in word by word with the speaking ring on; in translation mode the spoken words sit small and grey on top, three pulsing dots wait under them, then the translation fades in below in your language (36 languages have a written sample; the others show two soft bars). If you read in English, Maya speaks Spanish. Off, the tile shows a "Captions off" tag and no box. Reduced motion shows the finished pair, still.
- **Show captions:** a 40×24 switch (Slate off, green on) with a two-line explanation that everyone sees when captions are on.
- **Show them:** two radio cards side by side (stacked on phones), Raised-grey icon circle, 15px/600 title, 13px note: "As spoken" and "Translated for me". The chosen card gets a 2px green inset ring, a 12% green wash and a green icon circle. Both dim to 45% while captions are off.
- **Translate into:** shown only for translation, an uppercase label over a Well select of 57 languages (English name and native name) with the country flag (24×18, 3px corners) inside its left edge; the flag follows the browser's region when it names one (pt-PT shows Portugal).
- A Fog Ink note says translation is only on your screen; the footer (Panel grey) holds a green Done. Escape, the close button and a backdrop click also close it and return focus to the toggle.

### In-call
- **Stage:** black. Tiles have 8px corners; with camera off a tile is tinted with 30% of the person's speaker colour over Well, with a centred avatar circle in that colour.
- **Name tag:** bottom-left, 60% black, 6px corners, 14px/600 white.
- **Badges:** 28px circles top-right (muted mic, voice excluded, raised hand in amber).
- **Speaking ring:** inset 3px realize Green plus 2px dark inner ring, faded in over 120ms.
- **Controls:** 52px round buttons on Panel grey, centred in the 88px bar; red when a device is off, green when captions are on; the hang-up is a red 68px capsule at the end. Room time and name sit left; 44px icon toggles (details, people with a count badge, chat with an unread dot, transcript) sit right, active in Green Wash.
- **Tooltips:** Abyss, 8px corners, 14px/600, 12px above the control.
- **More menu:** Abyss, 8px corners, 40px items with 4px corners in Mist Ink; hover and keyboard focus fill Deep Emerald (#047857) with white text, and right-aligned states ("Off", or green "On") turn white.
- **Side panels:** 360px Panel-grey sheets with 8px corners, a 52px header (Inter 700 16px, round close), and a toolbar of compact buttons for the transcript. A translated transcript line shows the spoken words first (14px, Fog Ink) and the translation under them in Ink.
- **Settings dialog:** Dialog grey (#313338), 12px corners, 520px, 20px Inter 700 title, uppercase field labels, Well selects.
- **Transcription chip:** top-left full pill in near-black with a pulsing green dot and a grey "Exclude my voice" pill button with green text. It shows whenever anyone's speech is being transcribed.

### Captions conversation (signature, required)
The owner asked on 04/12/2026 that a viewer follow the whole reasoning on the stage, without opening the transcript. So captions are a running conversation on a 92% near-black rounded panel (12px corners, hairline ring) that fills the whole band: the full width of the stage (16px in from each side, 8px on phones) and the band's height, so it never narrows as the video shrinks.
- **Turns:** consecutive sentences from one person run on as one paragraph; a new turn starts when someone else speaks. The speaker's name (13px/600, Mist Ink, max 16ch) and colour dot sit in a left column shared by all turns and stay pinned at the top of the box while their turn scrolls past.
- **Reading column:** the names and words sit in a centred column inside the box; a line stops at 48× the type size (about 95 characters), so on wide screens the eye can find the next line. The box itself stays full width.
- **One size for everything:** 22px/31px, weight 500, white, growing with the window up to 26px/37px on wide screens (1.55vw); nothing shrinks or re-wraps as it ages. Earlier turns dim to 62%; the current turn is full white. Interim words are a touch greyer (#c4c9d2).
- **Rolling:** the newest words sit at the bottom and the box scrolls itself as they arrive. Older words fade out under a 44px gradient at the top edge instead of being sliced. Lines stay for three minutes (up to 60), so a pause never wipes the thread.
- **Reading back:** scroll (wheel or touch) inside the box to reread; it stops following and a "Latest" pill (Raised grey, down arrow, bottom-right) brings it back to the newest words.
- **Translated pairs:** with translation on, each sentence shows the spoken words above the translation (15px/21px up to 17px on wide screens, #9aa1ad) instead of swapping one for the other; pairs in a turn are 10px apart and the name lines up with the spoken line. While the translation is on its way, three pulsing dots hold its place. Words already in your language show once.
- **Divider:** a 44×4px grip (30% white with a 3px dark halo) centred on the box's top edge; on hover, focus or drag it turns green and widens to 72px. Dragging it up shrinks the video or shared screen and gives the captions more room; arrow keys move it 5% of the stage, Page Up/Down or Home/End jump to the limits, Enter or a double-click goes back to the default split. Tooltip: "Drag to resize · double-click to reset". It is a `role="separator"` with its share of the screen as the value. Its hit area is 18px tall (30px on phones).
- **Empty:** before anyone speaks, the box shows "Captions show here when someone speaks." centred in Fog Ink 15px.
- On phones: 17px/24px, spoken words 13px/18px, the name on its own row above the turn.

### Focus, selection and scrollbars
- **Focus:** `0 0 0 2px rgba(0,0,0,0.7), 0 0 0 4px #34d399` on every focusable element; fields use their inset 2px green ring instead.
- **Selection:** 35% realize Green with white text. **Caret:** realize Green.
- **Scrollbars:** thin; Abyss thumb in the app, 22% white thumb on the sky.

### Password screen
Standalone stylesheet with the same tokens: the night sky with the same two star tiles (served from /sky/ because the CSP forbids data: images), the top bar, and one 480px Dialog-grey card with a 24px Inter 700 title, an uppercase label, a lock-icon field and a full-width green Continue.

### Motion
One easing everywhere, `cubic-bezier(0.16, 1, 0.3, 1)`, at 160ms for state changes, 220ms for shape and tile resizing, 260ms for panels and captions, 220ms for the dialog opening (scale 0.96 to 1). The home sky is alive but slow: its star layer drifts upward 1000px every 200s, and eleven stars (four of them plus sparkles) twinkle between 12% and 75% opacity on 3.6 to 7.5s cycles, each out of step. Only the home moves; the other night pages keep a still sky. The home's feature showcase runs on its own clock (rAF, paused off screen): words type at 180ms each, the screen-share crossfade takes 420ms, bars grow over 520ms each 120ms apart, the pointer eases in and out, new chat lines rise 5px over 280ms. Reduced motion stops the drift and the twinkle and cuts all transitions and view transitions to near zero.

## Do's and Don'ts

### Do:
- **Do** put the night sky (gradient #070823 → #0d0f45 → #161a78 → #1d2391, violet glow from below, square stars) behind every page outside the call, and black behind the call.
- **Do** use the app greys (#111214 / #1e1f22 / #2b2d31 / #313338 / #383a40) for anything you work in: panels, menus, dialogs, cards.
- **Do** give the one big action on a night page the white button; use green for join, create and primary inside the app.
- **Do** fill every field and pill on the sky opaquely (#080a2e / #1c1f5a) with a 1px rgba(255,255,255,0.16) ring.
- **Do** set page headlines in Unbounded 800 uppercase and everything else, including panel and dialog titles, in Inter.
- **Do** keep the green plate in its 20px translucent frame and fill it with a real app surface (on the home, the feature showcase built from the call's own parts).
- **Do** keep captions as a running conversation: one paragraph per turn, one type size, earlier turns dimmed, scroll back with a Latest pill.
- **Do** keep the captions box the full width of the stage; the divider changes only its height, and with captions on the video starts small.
- **Do** show translated captions as pairs, spoken words on top and the translation under them, in the stage and in the transcript.
- **Do** mark the speaker with the green ring and every person with their own palette colour.
- **Do** use tabular figures for clocks, timers, codes and counts.

### Don't:
- **Don't** use the Discord logo, Clyde or any mascot, characters, illustrations, Ginto or gg sans, or blurple (#5865F2).
- **Don't** bring back the game-console home row or the light Meet-like world.
- **Don't** set a handwritten or script headline.
- **Don't** use Unbounded for panel titles, dialog titles, buttons, labels or body text.
- **Don't** let stars show through a field, pill or control.
- **Don't** use green for decoration, a space cover or a speaker colour; green means join, live, on or focus.
- **Don't** use red except for leaving, an "off" device and errors.
- **Don't** add eyebrows or kickers above headlines; uppercase 12px labels are only for functional group headers and field labels.
- **Don't** go back to a few lines that shrink and expire: a paused or long thought must stay readable on the stage.
