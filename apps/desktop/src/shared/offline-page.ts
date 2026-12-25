/**
 * What the window shows when the web app can't load (no network, Wi-Fi
 * captive portal, Vercel down), in place of Chromium's own error page. It
 * reloads by itself when the computer comes back online, and once the app's
 * address answers, because on a bad network the computer never says it was
 * offline. The button is for someone who won't wait. It says what the web app
 * says for the same trouble (`APP_GATE_WORDS`, `OFFLINE_COPY`).
 */

import { color, radius, size, space, type } from "@repo/theme/tokens";

/**
 * The window's ground, from the new Frapp's tokens (`@repo/theme/tokens`,
 * #6447): the frame reads its colours, sizes and type there and nowhere
 * else, so the strip, this page and the web app under them are one black.
 */
export const WINDOW_BACKGROUND = color.ground;

/** How long after an ask with no answer the page asks again. */
export const RETRY_MS = 10_000;
/** How long an ask waits for its answer. */
const ANSWER_MS = 20_000;
/** How long the app may take to come once its address has answered. */
export const ARRIVE_MS = 60_000;

/** A type role as a CSS `font` size and line height. */
const sized = (role: { size: number; lineHeight: number }) =>
  `${role.size}px/${role.lineHeight}px`;

export function offlinePageHtml(appUrl: string, appName: string): string {
  // The URL goes into a script as a JSON string, so a quote can't break out.
  const target = JSON.stringify(appUrl).replace(/</g, "\\u003c");
  // The name is one of two constants (`variant.ts`), escaped all the same.
  const name = appName.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src ${new URL(appUrl).origin}">
<title>${name}</title>
<style>
  html, body { height: 100%; margin: 0; }
  body {
    display: flex; align-items: center; justify-content: center;
    background: ${WINDOW_BACKGROUND}; color: ${color.text};
    font: ${sized(type.label)} system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  main { max-width: ${size.dialogPhone}px; text-align: center; padding: ${space[6]}px; }
  h1 { font: 600 ${sized(type.title)} system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0 0 ${space[1]}px; }
  p { margin: 0 0 ${space[4]}px; color: ${color.textMuted}; }
  button {
    font: inherit; font-weight: 700; color: inherit; background: transparent; cursor: pointer;
    height: ${size.control}px; padding: 0 ${space[4]}px;
    border: 1px solid ${color.controlEdge}; border-radius: ${radius.full}px;
  }
  button:hover { background: ${color.fillHover}; }
  button:active { background: ${color.fillActive}; }
  button:focus-visible { outline: 3px solid ${color.focus}; outline-offset: 2px; }
</style>
</head>
<body>
<main>
  <h1>${name} didn't load</h1>
  <p>No connection.</p>
  <button type="button" id="retry">Try again</button>
</main>
<script>
  const target = ${target};
  let timer = 0, goes = 0;
  const askIn = (ms) => { clearTimeout(timer); timer = setTimeout(ask, ms); };
  // Once it goes, nothing asks again for a while, because a second going
  // cancels the first.
  const retry = () => { goes += 1; askIn(${ARRIVE_MS}); location.href = target; };
  document.getElementById("retry").addEventListener("click", retry);
  window.addEventListener("online", retry);
  // It asks before it goes: going to an address that doesn't answer lands
  // back here, one step of history longer each time.
  const ask = () => {
    const before = goes;
    fetch(target, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(${ANSWER_MS}) })
      .then(() => { if (goes === before) retry(); }, () => { if (goes === before) askIn(${RETRY_MS}); });
  };
  askIn(${RETRY_MS});
</script>
</body>
</html>`;
}
