/**
 * Health's frame as the server draws it: the tab row every Health tab has
 * (web/kit/page-header.tsx draws the same row in React), for the key dialogs
 * (connect-pages.ts) to open over. Every tab itself is a React page (#7184).
 */

import { HEALTH_PATH, HEALTH_TABS } from "../../web/routes.js";
import { escapeHtml, shell, type Viewer } from "./pages.js";


/** Health's frame with its tab row, Overview marked, and a dialog over it. */
export function healthFrame(session: Viewer, over: string): string {
  const tabs = HEALTH_TABS.map((tab) => `<a${tab.to === HEALTH_PATH ? ' class="on" aria-current="page"' : ""} href="${tab.to}">${escapeHtml(tab.label)}</a>`).join("");
  return shell(HEALTH_PATH, session, "Health", `<h1>Health</h1><span class="seg" role="group" aria-label="Health views">${tabs}</span><span class="fx"></span>`, "", over);
}
