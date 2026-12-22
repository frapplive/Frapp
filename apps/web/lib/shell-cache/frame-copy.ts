/**
 * What the app's empty frame (`frapp/shell/app-frame.tsx`) needs to look
 * like this member's app before any code runs: the chapter's colour, the
 * member's density and which sidebar rows their space has.
 *
 * The server draws one frame for everyone, from a static page, so it can't
 * know any of these. The running shell keeps them here as the CSS that sets
 * them, scoped to the frame (`FRAME_ATTRIBUTE`), and a small script in the
 * page puts that CSS in the head while the page is still being read, before
 * its first paint. Nothing in it says who the member is, and it is dropped
 * with the rest of the shell cache (`clearShellCache`): on sign-out, and
 * when the account or the chapter changes.
 *
 * No imports, for the same reason as `shell-cache-clear.ts`.
 */
export const FRAME_STORAGE_KEY = "frapp_frame";

/** On the frame's root element: every kept rule is scoped to it. */
export const FRAME_ATTRIBUTE = "data-app-frame";
/** On a sidebar row of the frame, holding the row's key. */
export const FRAME_ROW_ATTRIBUTE = "data-frame-row";
/** The cookie that says Members was closed (`frapp/chat/side-pane.ts`). */
export const MEMBERS_HIDDEN_COOKIE = "frapp_chat_members_hidden";
/** On the frame's Members pane. */
export const FRAME_MEMBERS_ATTRIBUTE = "data-frame-members";

const STYLE_ID = "frapp-frame-copy";

export function keepFrameCopy(css: string): void {
  try {
    window.localStorage.setItem(FRAME_STORAGE_KEY, css);
  } catch {
    // Storage refused: the next load draws the frame everyone gets.
  }
}

/** Drops the copy, and its rules from a page that already read them. */
export function clearFrameCopy(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(FRAME_STORAGE_KEY);
  } catch {
    // Ignore: the next shell to open writes over it.
  }
  document.getElementById(STYLE_ID)?.remove();
}

/**
 * The script itself, as text for the page. `textContent` never parses its
 * input as HTML, so a value here can only ever be CSS.
 */
export function frameCopyScript(): string {
  return `(function(){try{var c=localStorage.getItem(${JSON.stringify(FRAME_STORAGE_KEY)})||"";if(document.cookie.split("; ").indexOf(${JSON.stringify(`${MEMBERS_HIDDEN_COOKIE}=1`)})>-1)c+="[${FRAME_ATTRIBUTE}] [${FRAME_MEMBERS_ATTRIBUTE}]{display:none}";if(c){var s=document.createElement("style");s.id=${JSON.stringify(STYLE_ID)};s.textContent=c;document.head.appendChild(s)}}catch(e){}})()`;
}
