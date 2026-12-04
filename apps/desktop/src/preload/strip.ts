/**
 * The title strip's preload (`shared/title-strip.ts`): wires its back and
 * forward arrows to the main process, and greys each out while there is
 * nowhere to go. The strip's own page runs no script (its CSP allows none);
 * this runs beside it, sandboxed, and exposes nothing to the page. It can't
 * import `shared/history.ts`, so the channel names are written out here and
 * `history.spec.ts` checks them.
 */
import { ipcRenderer } from "electron";

let state = { back: false, forward: false };

function draw(): void {
  for (const step of ["back", "forward"] as const) {
    const button = document.getElementById(step);
    if (button instanceof HTMLButtonElement) button.disabled = !state[step];
  }
}

ipcRenderer.on("frapp-strip:state", (_event, next: { back: boolean; forward: boolean }) => {
  state = { back: next.back === true, forward: next.forward === true };
  draw();
});

window.addEventListener("DOMContentLoaded", () => {
  for (const step of ["back", "forward"] as const) {
    document.getElementById(step)?.addEventListener("click", () => ipcRenderer.send("frapp-strip:step", step));
  }
  draw();
});
