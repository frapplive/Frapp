import type { HouseLink } from "./link";
import type { HouseScene } from "./scene";

/**
 * Has a drawing show what a website's `link` says, and turn a little after a
 * mouse that moves over `turnsOver`, until `over` ends it.
 */
export function connect(
  scene: HouseScene,
  link: HouseLink,
  { over, turnsOver }: { over: AbortSignal; turnsOver?: EventTarget },
): void {
  link.opened((commands) => commands.forEach((command) => scene.send(command)));
  over.addEventListener("abort", () => {
    link.closed();
    scene.stop();
  });
  turnsOver?.addEventListener(
    "pointermove",
    (event) => {
      const { clientX, pointerType } = event as PointerEvent;
      if (pointerType === "mouse")
        scene.glance((clientX / window.innerWidth) * 2 - 1);
    },
    { signal: over, passive: true },
  );
}
