import type { HouseScene } from "@repo/house-scene";
import { connect } from "@repo/house-scene/connect";
import type { HouseLink } from "@repo/house-scene/link";
import type { HouseFrame, HouseSetting } from "@repo/house-scene/view";
import { reportHouseFailure } from "./house-report";

/** How a house is placed on the page: how far in from each edge of its canvas the words come, and what is round it. */
export type Placing = (canvas: HTMLCanvasElement) => {
  frame?: Partial<HouseFrame>;
  setting: HouseSetting;
};

type OnThePage = {
  placed: Placing;
  glances: boolean;
  onUp: (up: boolean) => void;
};

const EDGES: HouseFrame = { top: 0, right: 0, bottom: 0, left: 0 };
/** The drawing is fetched, and its first picture made, a screen before anybody gets to it. */
const AHEAD = "100% 0px";
/** How fast the page goes, in points a ms, when it's flying past under a thumb. */
const FLYING = 1;
/** How long it has gone slower than that, in ms, for the flight to be over. */
const LANDS = 150;
/** The least the shared pole of two houses moves by, in points, for the page to move them after it. */
const MOVED = 0.1;

/** Gives back what tells the canvas's stylesheet where the shared pole is now, and says whether there is one. */
function placePole(canvas: HTMLCanvasElement, scene: HouseScene) {
  let [pole, unit] = [0, 0];
  return () => {
    const at = scene.pole();
    if (!at) return false;
    if (Math.abs(at.x - pole) + Math.abs(at.unit - unit) > MOVED) {
      ({ x: pole, unit } = at);
      canvas.style.setProperty("--pole", `${pole}px`);
      canvas.style.setProperty("--unit", `${unit}px`);
    }
    return true;
  };
}

/**
 * Gives back whether the page is flying past, and says when that changes.
 * A picture of the house keeps the browser busy for long enough that a page
 * flying past goes black. Somebody who reads their way down never gets there.
 */
function watchFlight(over: AbortSignal, changed: () => void) {
  let [y, at] = [window.scrollY, performance.now()];
  let landing = 0;
  window.addEventListener(
    "scroll",
    () => {
      const now = performance.now();
      const fast = Math.abs(window.scrollY - y) > FLYING * (now - at);
      [y, at] = [window.scrollY, now];
      if (!fast) return;
      const tookOff = !landing;
      window.clearTimeout(landing);
      landing = window.setTimeout(() => {
        landing = 0;
        changed();
      }, LANDS);
      if (tookOff) changed();
    },
    { passive: true, signal: over },
  );
  over.addEventListener("abort", () => window.clearTimeout(landing));
  return () => landing !== 0;
}

/**
 * Runs the app's house on a canvas, and gives back what ends it. It draws its
 * first picture when somebody is near, and after that only while they can see
 * it, and nothing while the page flies past. `link` says what to show, and
 * holds on to it until there is a drawing to tell.
 *
 * The canvas has three properties for its stylesheet: how big the page shows
 * it (`--shown`), and for one of a pair, where in it their shared pole is
 * (`--pole`) and how big its house's unit is (`--unit`).
 */
export function runHouse(
  canvas: HTMLCanvasElement,
  link: HouseLink,
  { placed, glances, onUp }: OnThePage,
): () => void {
  if (!("IntersectionObserver" in window && "ResizeObserver" in window))
    return () => undefined;
  const run = new AbortController();
  const over = run.signal;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let [opened, close, onScreen, drawn] = [false, false, false, false];
  let rest = () => {};
  const flying = watchFlight(over, () => rest());
  const away = () => {
    const seen = drawn ? onScreen && !document.hidden : close;
    // With motion reduced it only draws what has changed, which is there before anybody is.
    return flying() || !(seen || still.matches);
  };
  const lose = (reason: string) => {
    if (over.aborted) return;
    run.abort();
    onUp(false);
    reportHouseFailure(reason);
  };

  async function open() {
    const { HouseScene } = await import("@repo/house-scene");
    if (over.aborted) return;
    const section = canvas.parentElement!;
    let next = 0;

    const measure = () => {
      const { frame, setting } = placed(canvas);
      canvas.style.setProperty("--shown", String(setting.shown ?? 1));
      link.surround(setting);
      link.leaveFree({ ...EDGES, ...frame });
    };
    link.move(still.matches);
    link.pause(away());
    measure();
    const scene = new HouseScene(
      canvas,
      (event) => {
        if (over.aborted) return;
        if (event.type === "failed") lose(event.message);
        if (event.type !== "drawn") return;
        drawn = true;
        rest();
        onUp(true);
      },
      {
        family: getComputedStyle(canvas).fontFamily,
        reduced: still.matches,
      },
    );
    connect(scene, link, { over, turnsOver: glances ? section : undefined });

    const place = placePole(canvas, scene);
    // You sway a little as you look, and so does the pole.
    const follow = () => {
      if (place() && !still.matches) next = requestAnimationFrame(follow);
    };
    rest = () => {
      link.pause(away());
      cancelAnimationFrame(next);
      if (!away()) follow();
    };

    // Made after the drawing's own, so it comes once the canvas has been drawn at its new size.
    const sizes = new ResizeObserver(() => {
      // On its way out with the page it has no size, a moment before this ends.
      if (!canvas.isConnected) return;
      measure();
      place();
    });
    for (const part of [section, ...section.children]) sizes.observe(part);
    const sight = new IntersectionObserver((seen) => {
      onScreen = seen.at(-1)!.isIntersecting;
      rest();
    });
    sight.observe(canvas);
    over.addEventListener("abort", () => {
      cancelAnimationFrame(next);
      sizes.disconnect();
      sight.disconnect();
    });
    document.addEventListener("visibilitychange", rest, { signal: over });
    still.addEventListener(
      "change",
      () => {
        link.move(still.matches);
        rest();
      },
      { signal: over },
    );
  }

  const near = new IntersectionObserver(
    (seen) => {
      close = seen.at(-1)!.isIntersecting;
      if (opened || !close) return rest();
      opened = true;
      open().catch((error: unknown) => lose(String(error)));
    },
    { rootMargin: AHEAD },
  );
  near.observe(canvas);
  over.addEventListener("abort", () => near.disconnect());
  return () => run.abort();
}
