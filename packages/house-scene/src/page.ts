/**
 * The page the phone shows the house in (`scripts/build-page.cjs` wraps it):
 * the drawing and nothing else, told what to show by the app around it. Every
 * word, field and button on the screen is the app's own.
 */
import { HouseScene } from "./scene";
import type { HouseCommand, HouseEvent } from "./view";

declare global {
  interface Window {
    /** What the app calls, through the WebView's `injectJavaScript`. */
    house?: (...commands: HouseCommand[]) => void;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

const tell = (event: HouseEvent): void =>
  window.ReactNativeWebView?.postMessage(JSON.stringify(event));

window.addEventListener("error", ({ message }) =>
  tell({ type: "failed", message }),
);

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const scene = new HouseScene(canvas, tell, { family: "Figtree" });
window.house = (...commands) =>
  commands.forEach((command) => scene.send(command));
tell({ type: "ready" });
