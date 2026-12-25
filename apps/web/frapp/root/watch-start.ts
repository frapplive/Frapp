/**
 * Gets a page going whose app never started: one of its scripts
 * didn't download, or the page itself was cut short. Nothing of the app runs
 * then, so nothing of it can try again, and the empty frame the server sent
 * (`shell/app-frame.tsx`) would stay up for good, network or not
 * (Paul's desktop app, 2026-12-25).
 *
 * `watchStart` is sent as text inside the page (`watchStartScript`), so it
 * may use nothing from outside its own body: no import, no constant, no
 * helper. It ends once the app says it runs (`useStarted`) and every file of
 * the page is here. The app's word alone isn't enough: React runs with a file
 * missing, and stops for good at the first thing that needs it.
 */

/** Holds a `StuckStart` from the first trouble until a start that works. */
export const STUCK_START_KEY = "frapp_stuck_start";

/** Past this, a start that is still going says so. */
export const SLOW_START_MS = 10_000;

/** On the frame: empty, or the note it shows (`frapp/shell/start-notes.tsx`). */
export const START_ATTRIBUTE = "data-start";
/** On each note, holding its name. */
export const START_NOTE_ATTRIBUTE = "data-start-note";
/** On a note's Try again. */
export const START_RETRY_ATTRIBUTE = "data-start-retry";
/** On the frame while that press is being answered. */
export const START_TRYING_ATTRIBUTE = "data-start-trying";

/**
 * What the frame says: files are still coming, there is no connection, or it
 * didn't start for a reason that isn't the member's network.
 */
export type StartNote = "slow" | "offline" | "broken";

export interface StuckStart {
  /** When it was first noticed, by the device's clock. */
  at: number;
  /**
   * `unreachable`: a file didn't arrive. `missing`: the server has no such
   * file. `silent`: every file is here and the app still didn't start.
   */
  cause: "unreachable" | "missing" | "silent";
  /** Reloads in a row made with the network there. They are bounded. */
  reloads: number;
  /** The last thing the page did was reload itself. */
  reloaded: boolean;
}

declare global {
  interface Window {
    /** The app runs. `ended` is called once nothing of it is missing. */
    __frappStarted?: (ended: () => void) => void;
  }
}

/** What `watchStart` is handed, since it can't read a constant. */
export const START_SETTINGS = {
  key: STUCK_START_KEY,
  slowMs: SLOW_START_MS,
  start: START_ATTRIBUTE,
  noteOf: START_NOTE_ATTRIBUTE,
  retry: START_RETRY_ATTRIBUTE,
  trying: START_TRYING_ATTRIBUTE,
};

/** Runs in the page as text: see the top of this file. */
export function watchStart({
  key,
  slowMs,
  start,
  noteOf,
  retry,
  trying,
}: typeof START_SETTINGS): void {
  /** After the page's own `load`, and after every file is here. */
  const settleMs = 4_000;
  const graceMs = 5_000;
  /** A file that sends nothing for this long isn't coming. */
  const silentMs = 15_000;
  const longestWaitMs = 15_000;
  /** Reloading a page whose files are all here seldom helps twice. */
  const maxReloads = 2;

  /** The app said it runs, and what to call once the watch is over. */
  let running: (() => void) | undefined;
  let over = false;
  let looking = false;
  /** Each file of the page has arrived or failed. */
  let settled = false;
  /** A file of this page failed, so it can't start without a reload. */
  let failed = false;
  /** The network failed under this page, so reloading it isn't in vain. */
  let cut = false;
  let tries = 0;
  const noticed = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The files known to be in the browser's cache. */
  const here: Record<string, boolean> = {};

  const last = (): StuckStart | null => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") as StuckStart;
    } catch {
      return null;
    }
  };
  const before = last();
  /** Someone who came back by themselves gets the full count again. */
  let reloads = before?.reloaded ? before.reloads : 0;
  const note = (cause: StuckStart["cause"], reloaded: boolean) => {
    if (reloaded && !cut) reloads += 1;
    const now: StuckStart = {
      at: before?.at ?? noticed,
      cause,
      reloads,
      reloaded,
    };
    try {
      localStorage.setItem(key, JSON.stringify(now));
      return true;
    } catch {
      // Nowhere to count reloads, so only a cut network may ask for one.
      return cut;
    }
  };

  /** Only the app's own page has a frame to say it on, if it came whole. */
  const frame = () => document.querySelector(`[${start}]`);
  const say = (what: StartNote) => {
    if (!frame()?.querySelector(`[${noteOf}="${what}"]`)) return;
    frame()?.setAttribute(start, what);
    frame()?.removeAttribute(trying);
  };

  /** Reads all of one address, however slowly, as long as it keeps coming. */
  const read = (
    url: string,
    cache: RequestCache,
  ): Promise<"here" | "unreachable" | "down" | "missing"> => {
    const stop = new AbortController();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const heard = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => stop.abort(), silentMs);
    };
    heard();
    return fetch(url, { cache, signal: stop.signal })
      .then((answer) => {
        if (answer.status >= 400 && answer.status < 500) return "missing";
        if (!answer.ok) return "down";
        if (!answer.body) return "here";
        const body = answer.body.getReader();
        const next = (): Promise<"here"> =>
          body.read().then(({ done }) => {
            heard();
            return done ? "here" : next();
          });
        return next();
      })
      .catch(() => "unreachable" as const)
      .then((end) => {
        clearTimeout(quiet);
        return end;
      }) as Promise<"here" | "unreachable" | "down" | "missing">;
  };

  const lookIn = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(look, ms);
  };

  const again = (what: StartNote) => {
    note("unreachable", false);
    say(what);
    looking = false;
    tries += 1;
    lookIn(Math.min(1_000 * 2 ** tries, longestWaitMs));
  };

  const reload = (cause: StuckStart["cause"]) => {
    if (!cut && reloads >= maxReloads) {
      note(cause, false);
      say("broken");
      return;
    }
    // The page has to be there too, or the reload trades it for the
    // browser's own error page.
    void read(location.href, "no-store").then((end) => {
      if (over) return;
      if (end === "unreachable" || end === "down") {
        cut = true;
        again(end === "down" ? "broken" : "offline");
      } else if (note(cause, true)) location.reload();
      else say("broken");
    });
  };

  /**
   * Asks for every file of the page. The ones that did arrive come from the
   * browser's cache, and one that didn't is in it after this, so the reload
   * needs nothing but the page.
   */
  function look(): void {
    if (over || looking) return;
    looking = true;
    clearTimeout(timer);
    // Files that are here answer at once, so only a wait for one is told.
    const late = setTimeout(
      () => {
        if (!over && !cut) say("slow");
      },
      Math.max(500, slowMs - (Date.now() - noticed)),
    );
    const urls = Array.from(
      document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
        'script[src*="/_next/"], link[rel="stylesheet"][href*="/_next/"]',
      ),
      (file) => ("src" in file ? file.src : file.href),
    );
    void Promise.all(
      urls.map((url) =>
        here[url]
          ? "here"
          : // A second try goes around a download that hangs.
            read(url, tries ? "reload" : "default").then((end) => {
              here[url] = end === "here";
              return end;
            }),
      ),
    ).then((ends) => {
      clearTimeout(late);
      if (over) return;
      const unreachable = ends.includes("unreachable");
      if (unreachable || ends.includes("down")) {
        failed = cut = true;
        again(unreachable ? "offline" : "broken");
      } else if (ends.includes("missing")) reload("missing");
      else if (failed) reload("unreachable");
      else if (running) finish();
      // Nothing failed: it may be starting right now.
      else timer = setTimeout(() => reload("silent"), graceMs);
    });
  }

  const onError = ({ target }: Event) => {
    const file = target as Partial<HTMLScriptElement & HTMLLinkElement>;
    const url = file.src || (file.rel === "stylesheet" && file.href) || "";
    if (!url.includes("/_next/")) return;
    failed = true;
    look();
  };
  // By now each file has arrived or failed. One that failed before this script
  // ran told nobody, and left an entry with nothing in it.
  const onLoad = () => {
    failed ||= performance
      .getEntriesByType("resource")
      .some(
        (file) =>
          file.name.includes("/_next/static/") &&
          (file as PerformanceResourceTiming).decodedBodySize === 0,
      );
    settled = true;
    if (running && !failed) finish();
    else lookIn(failed ? 0 : settleMs);
  };
  const onOnline = () => {
    if (failed) look();
  };
  // Try again, on the note: nothing of the app is there to hear it.
  const onClick = ({ target }: Event) => {
    if (!(target as Element).closest(`[${retry}]`)) return;
    frame()?.setAttribute(trying, "");
    // Still looking with that said: it had stopped trying by itself.
    if (looking && frame()?.getAttribute(start) === "broken") location.reload();
    else look();
  };
  // An element's own error doesn't bubble, so it is caught on its way down.
  window.addEventListener("error", onError, true);
  window.addEventListener("load", onLoad);
  window.addEventListener("online", onOnline);
  document.addEventListener("click", onClick);
  lookIn(slowMs);

  function finish(): void {
    over = true;
    clearTimeout(timer);
    window.removeEventListener("error", onError, true);
    window.removeEventListener("load", onLoad);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("click", onClick);
    // The app has its own words for anything but a wait that goes on.
    if (frame()?.getAttribute(start) !== "slow")
      frame()?.setAttribute(start, "");
    running?.();
  }

  window.__frappStarted = (ended) => {
    running = ended;
    if (over) ended();
    else if (settled && !failed) finish();
  };
}

/** The watch as text for the page. */
export function watchStartScript(): string {
  return `(${watchStart.toString()})(${JSON.stringify(START_SETTINGS)})`;
}
