// Server-rendered password screen. No scripts; the only dynamic values are a fixed
// message picked by code and a room code that already passed ROOM_RE (escaped anyway).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LOCK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
const ALERT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>';

const MESSAGES = {
  wrong: "That password isn't right. Check it and try again.",
  locked: (min) => `Too many wrong passwords from this network. Try again in ${min} minute${min === 1 ? '' : 's'}.`,
  busy: 'Too many people are signing in right now. Wait a moment, then try again.',
  expired: 'Your session ended. Enter the password again to continue.',
  blocked: "This sign-in didn't come from this page. Open the page again and retry.",
};

/**
 * @param {{ base: string, next?: string|null, error?: 'wrong'|'busy'|'expired'|'blocked'|null, lockedMin?: number }} o
 */
export function loginPage(o) {
  const base = o.base; // '/realizemeeting/'
  const msg = o.lockedMin ? MESSAGES.locked(o.lockedMin) : o.error ? MESSAGES[o.error] : '';
  const fieldError = o.error === 'wrong';
  const joining = o.next ? `<p class="lede">You're joining <b>${esc(o.next)}</b>. realize is private, so enter the password first. Ask the person who invited you if you don't have it.</p>`
    : '<p class="lede">realize is private. Ask the person who invited you if you don\'t have the password.</p>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="same-origin">
<title>Enter password · realize</title>
<link rel="icon" type="image/png" href="${base}brand/favicon.png">
<link rel="stylesheet" href="${base}login.css">
</head>
<body>
<header class="topbar"><span class="brand"><i class="mark" aria-hidden="true"></i><span class="name"><b>realize</b><small class="powered">powered by <img src="${base}brand/realizegreen-wordmark.png" alt="RealizeGreen" width="107" height="10"></small></span></span></header>
<main>
  <form class="gate" method="post" action="${base}login" autocomplete="on">
    <h1>Enter the password</h1>
    ${joining}
    ${msg && !fieldError ? `<p class="notice" role="alert">${esc(msg)}</p>` : ''}
    <label class="title" for="password">Password</label>
    <div class="field${fieldError ? ' invalid' : ''}">${LOCK}<input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256" autofocus${fieldError ? ' aria-invalid="true" aria-describedby="pw-err"' : ''}${o.lockedMin ? ' disabled' : ''}></div>
    ${fieldError ? `<p class="error" id="pw-err" role="alert">${ALERT}<span>${esc(msg)}</span></p>` : ''}
    ${o.next ? `<input type="hidden" name="next" value="${esc(o.next)}">` : ''}
    <button type="submit"${o.lockedMin ? ' disabled' : ''}>Continue</button>
  </form>
</main>
</body>
</html>`;
}
