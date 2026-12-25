/**
 * Gets a page going whose app never started: one of its scripts
 * didn't download, or the page itself was cut short. Nothing of the app runs
 * then, so nothing of it can try again, and the empty frame the server sent
 * (`shell/app-frame.tsx`) would stay up for good, network or not
 * (Paul's desktop app, 2026-12-25).
 *
 * It fetches what is missing until it is here, then puts it back into the
 * page, which starts from there with nothing lost. Only a page that can't be
 * mended that way is reloaded, and never one whose app has opened.
 *
 * `watchStart` is sent as text inside the page (`watchStartScript`), so it
 * may use nothing from outside its own body: no import, no constant, no
 * helper. It ends once the app says it runs (`useStarted`) and every file of
 * the page is here. The app's word alone isn't enough: React runs with a file
 * missing, and stops for good at the first thing that needs it.
 */

import { timing } from "@repo/theme/tokens";
import { RETRY_SHOWN_MS } from "@repo/validation";

/** Holds a `StuckStart` from the first trouble until it has been reported. */
export const STUCK_START_KEY = "frapp_stuck_start";

/** On the frame: empty, or the note it shows (`shell/start-notes.tsx`). */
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
  /** Someone pressed Try again, or came back by themselves. */
  helped: boolean;
  /** Set once the app runs whole: when. */
  ended?: number;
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
  slowMs: timing.startSlow,
  pressMs: RETRY_SHOWN_MS,
  start: START_ATTRIBUTE,
  noteOf: START_NOTE_ATTRIBUTE,
  retry: START_RETRY_ATTRIBUTE,
  trying: START_TRYING_ATTRIBUTE,
};

/** Runs in the page as text: see the top of this file. */
export function watchStart({
  key,
  slowMs,
  pressMs,
  start,
  noteOf,
  retry,
  trying,
}: typeof START_SETTINGS): void {
  type Cause = StuckStart["cause"];
  type PageFile = HTMLScriptElement | HTMLLinkElement;

  /** From the last file's arrival to the first look, and to the next. */
  const settleMs = 4_000;
  const graceMs = 5_000;
  /** With nothing at all coming for this long, nothing is on its way. */
  const silentMs = 15_000;
  const longestWaitMs = 15_000;
  /** Reloading a page whose files are all here seldom helps twice. */
  const maxReloads = 2;
  /** Nor does putting one file back, when something on the device bars it. */
  const maxPuts = 2;

  /** The app said it runs, and what to call once the watch is over. */
  let running: (() => void) | undefined;
  /** Someone has typed something, which a reload would lose. */
  let typed = false;
  let over = false;
  let looking = false;
  /** The page's own `load` has fired: each file has arrived or failed. */
  let settled = false;
  /** Every file is here, and the app has been given its time to start. */
  let waited = false;
  /** The network failed under this page, so reloading it isn't in vain. */
  let cut = false;
  /** Out of reloads: only a press asks for another. */
  let spent = false;
  /** When anything of the page last arrived. */
  let heard = 0;
  let tries = 0;
  let pressed = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let letGo: ReturnType<typeof setTimeout> | undefined;
  /** By address: in the browser's cache, run by the page, failed under it. */
  const here: Record<string, boolean> = {};
  const got: Record<string, boolean> = {};
  const lost: Record<string, boolean> = {};
  const puts: Record<string, number> = {};

  // ---- What is kept for the next start, and for the report.

  const last = (): StuckStart | null => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") as StuckStart;
    } catch {
      return null;
    }
  };
  const keep = (now: StuckStart): boolean => {
    try {
      localStorage.setItem(key, JSON.stringify(now));
      return true;
    } catch {
      return false;
    }
  };
  /** The stuck start this load carries on with, if the one before it was. */
  const kept = last();
  let stuck = kept && !kept.ended ? kept : null;
  /** Someone who came back by themselves gets the full count again. */
  let reloads = stuck?.reloaded ? stuck.reloads : 0;
  let helped = stuck ? stuck.helped || !stuck.reloaded : false;
  const note = (cause: Cause, reloaded: boolean): boolean => {
    if (reloaded && !cut) reloads += 1;
    stuck = { at: stuck?.at ?? Date.now(), cause, reloads, reloaded, helped };
    // With nowhere to count reloads, only a cut network may ask for one.
    return keep(stuck) || cut;
  };

  // ---- What the frame says. Only the app's own page has one, if it came whole.

  const frame = () => document.querySelector(`[${start}]`);
  const hold = (held: boolean) => {
    // With no note in it the frame has the gate's card, which holds the rows
    // itself (`AppFrame`).
    if (!frame()?.querySelector(`[${noteOf}]`)) return;
    // A row pressed with no connection trades Frapp for the browser's own
    // error page.
    frame()?.querySelector("nav")?.toggleAttribute("inert", held);
  };
  const say = (what: StartNote) => {
    if (!frame()?.querySelector(`[${noteOf}="${what}"]`)) return;
    frame()?.setAttribute(start, what);
    hold(what !== "slow");
  };
  const answerPress = () => {
    clearTimeout(letGo);
    letGo = setTimeout(
      () => {
        if (!looking) frame()?.removeAttribute(trying);
      },
      Math.max(0, pressed + pressMs - Date.now()),
    );
  };

  // ---- The page's files.

  const files = () =>
    Array.from(
      document.querySelectorAll<PageFile>(
        'script[src*="/_next/"]:not([nomodule]), link[rel="stylesheet"][href*="/_next/"]',
      ),
    );
  const addressOf = (file: PageFile) => ("src" in file ? file.src : file.href);
  /** What the browser's own downloads of it held: nothing yet is no entry. */
  const sizes = (url: string) =>
    (
      performance.getEntriesByName(
        url,
        "resource",
      ) as PerformanceResourceTiming[]
    )
      .filter((entry) => entry.initiatorType !== "fetch")
      .map((entry) => entry.decodedBodySize);
  const arrived = (url: string) =>
    !lost[url] &&
    (got[url] || (settled && !puts[url]) || sizes(url).some(Boolean));
  const filesHere = () => files().every((file) => arrived(addressOf(file)));
  /** False for good when the connection drops partway through the page. */
  const pageHere = () => document.readyState !== "loading";
  const whole = () => pageHere() && filesHere();

  /**
   * Reads all of one address, however slowly, for as long as anything of the
   * page keeps coming: on a slow connection this one may be far down the line.
   */
  const read = (
    url: string,
    cache: RequestCache,
  ): Promise<"here" | "unreachable" | "down" | "missing"> => {
    const stop = new AbortController();
    heard = Date.now();
    const quiet = setInterval(() => {
      if (Date.now() - heard >= silentMs) stop.abort();
    }, 1_000);
    return fetch(url, { cache, signal: stop.signal })
      .then((answer) => {
        if (answer.status >= 400 && answer.status < 500) return "missing";
        if (!answer.ok) return "down";
        if (!answer.body) return "here";
        const body = answer.body.getReader();
        const next = (): Promise<"here"> =>
          body.read().then(({ done }) => {
            heard = Date.now();
            return done ? "here" : next();
          });
        return next();
      })
      .catch(() => "unreachable" as const)
      .then((end) => {
        clearInterval(quiet);
        return end;
      }) as Promise<"here" | "unreachable" | "down" | "missing">;
  };

  /**
   * A file that failed in the page is never asked for again by itself. A new
   * tag for it is, and what waits on the file goes on once it has run.
   */
  const putBack = (file: PageFile) => {
    const url = addressOf(file);
    puts[url] = (puts[url] || 0) + 1;
    delete lost[url];
    const tag = document.createElement(file.tagName);
    for (const { name, value } of Array.from(file.attributes)) {
      tag.setAttribute(name, value);
    }
    file.replaceWith(tag);
  };

  // ---- Looking, and what to do about it.

  const lookIn = (ms: number) => {
    looking = false;
    clearTimeout(timer);
    timer = setTimeout(look, ms);
    if (pressed) answerPress();
  };

  const again = (what: "offline" | "broken") => {
    cut = true;
    note("unreachable", false);
    say(what);
    tries += 1;
    lookIn(Math.min(1_000 * 2 ** tries, longestWaitMs));
  };

  /**
   * The app has opened, whatever is missing, so it isn't reloaded in use. One
   * whose page was cut short is, until someone types: it has a sidebar, and a
   * page that never comes.
   */
  const inUse = () => running && !frame() && (pageHere() || typed);

  const reload = (cause: Cause) => {
    if (inUse()) {
      note(cause, false);
      return finish();
    }
    // The page has to be there too, or the reload trades it for the
    // browser's own error page. The copy goes into the browser's cache, over
    // one that hangs partway: a reload would go on waiting for that one.
    void read(location.href, "reload").then((end) => {
      if (over) return;
      if (end === "unreachable") return again("offline");
      if (end === "down") return again("broken");
      // It started while the page was asked for.
      if (inUse() || (running && whole())) return lookIn(0);
      if ((cut || reloads < maxReloads) && note(cause, true)) location.reload();
      else giveUp(cause);
    });
  };

  const giveUp = (cause: Cause) => {
    note(cause, false);
    if (running && !frame()) return finish();
    say("broken");
    spent = true;
    looking = false;
    if (pressed) answerPress();
  };

  /** Every file is in the browser's cache, but for one the server lacks. */
  const act = (missing: boolean) => {
    if (missing) return reload("missing");
    // One that failed, or that hangs while its copy came long ago.
    const behind = files().filter((file) => {
      const url = addressOf(file);
      return lost[url] || ((waited || cut) && !arrived(url));
    });
    if (behind.length) {
      if (behind.some((file) => (puts[addressOf(file)] || 0) >= maxPuts)) {
        return reload("unreachable");
      }
      note("unreachable", false);
      behind.forEach(putBack);
      waited = false;
      return lookIn(graceMs);
    }
    if (running && whole()) return finish();
    if (waited && !(running && pageHere())) {
      // An app that opened all the same isn't reloaded without end for it.
      if (!running) cut ||= !pageHere();
      return reload(cut || running ? "unreachable" : "silent");
    }
    // It may be starting right now.
    waited = true;
    lookIn(filesHere() ? graceMs : longestWaitMs);
  };

  /** Asks for every file of the page. What did arrive is in the cache. */
  function look(): void {
    if (over || looking || spent) return;
    looking = true;
    clearTimeout(timer);
    const urls = files().map(addressOf);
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
      if (over) return;
      if (ends.includes("unreachable")) again("offline");
      else if (ends.includes("down")) again("broken");
      else act(ends.includes("missing"));
    });
  }

  // ---- What the page tells.

  const pageFile = ({ target }: Event): string | null => {
    const { tagName, rel } = target as HTMLLinkElement;
    // Not a font, a picture or a preload: the app runs without those.
    if (tagName !== "SCRIPT" && !(tagName === "LINK" && rel === "stylesheet"))
      return null;
    const url = addressOf(target as PageFile);
    return url.includes("/_next/") ? url : null;
  };
  const onFileError = (event: Event) => {
    const url = pageFile(event);
    if (!url) return;
    lost[url] = true;
    note("unreachable", false);
    look();
  };
  const onFile = (event: Event) => {
    const url = pageFile(event);
    if (!url) return;
    delete lost[url];
    got[url] = true;
    heard = Date.now();
    onHere();
  };
  /** Everything asked for so far is here, so the app should be starting. */
  const onHere = () => {
    if (running && whole()) finish();
    else if (filesHere() && !looking && !cut && !waited) lookIn(settleMs);
  };
  const onLoad = () => {
    // One that failed before this script ran told nobody, and left an entry
    // with nothing in it.
    for (const url of files().map(addressOf)) {
      const held = sizes(url);
      if (!got[url] && held.length && !held.some(Boolean)) lost[url] = true;
    }
    settled = true;
    if (filesHere()) onHere();
    else if (!looking && !cut) lookIn(0);
  };
  const onInput = () => {
    typed = true;
  };
  const onOnline = () => {
    if (cut) look();
  };
  // Try again, on the note: nothing of the app is there to hear it.
  const onClick = ({ target }: Event) => {
    if (!(target as Element).closest(`[${retry}]`)) return;
    helped = true;
    pressed = Date.now();
    frame()?.setAttribute(trying, "");
    if (spent) location.reload();
    else look();
    answerPress();
  };

  function finish(): void {
    over = true;
    clearTimeout(timer);
    clearTimeout(slow);
    document.removeEventListener("error", onFileError, true);
    document.removeEventListener("load", onFile, true);
    window.removeEventListener("load", onLoad);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("click", onClick);
    document.removeEventListener("input", onInput, true);
    // The app has its own words for anything but a wait that goes on.
    if (frame()?.getAttribute(start) !== "slow") {
      frame()?.setAttribute(start, "");
      hold(false);
    }
    if (stuck) keep({ ...stuck, helped, ended: Date.now() });
    running?.();
  }

  // An element's own events don't bubble, so they are caught on their way down.
  document.addEventListener("error", onFileError, true);
  document.addEventListener("load", onFile, true);
  window.addEventListener("load", onLoad);
  window.addEventListener("online", onOnline);
  document.addEventListener("click", onClick);
  document.addEventListener("input", onInput, true);
  const slow = setTimeout(() => {
    if (frame()?.getAttribute(start) === "") say("slow");
  }, slowMs);
  lookIn(slowMs);

  window.__frappStarted = (ended) => {
    running = ended;
    if (over) ended();
    else onHere();
  };
}

/** The watch as text for the page. */
export function watchStartScript(): string {
  return `(${watchStart.toString()})(${JSON.stringify(START_SETTINGS)})`;
}
