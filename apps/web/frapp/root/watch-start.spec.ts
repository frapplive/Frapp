// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  START_ATTRIBUTE,
  START_NOTE_ATTRIBUTE,
  START_RETRY_ATTRIBUTE,
  START_SETTINGS,
  START_TRYING_ATTRIBUTE,
  STUCK_START_KEY,
  type StuckStart,
  watchStart,
  watchStartScript,
} from "./watch-start";

const PAGE = "https://app.frapp.live/chat";
const FILE = "https://app.frapp.live/_next/static/chunks/a.js";
const OTHER = "https://app.frapp.live/_next/static/chunks/b.js";

type Answer = "ok" | "down" | "failing" | "gone" | "hangs";
/** What each address answers now. */
let answers: Record<string, Answer>;
const reload = vi.fn();
const asked = vi.fn();
const kept = () =>
  JSON.parse(
    localStorage.getItem(STUCK_START_KEY) ?? "null",
  ) as StuckStart | null;
const tagOf = (url: string) =>
  document.querySelector<HTMLScriptElement>(`script[src="${url}"]`)!;
const fileFails = (url = FILE) => tagOf(url).dispatchEvent(new Event("error"));
const fileArrives = (url = FILE) => tagOf(url).dispatchEvent(new Event("load"));
/** The connection drops partway: the browser never calls the page read. */
const pageCutShort = () =>
  vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
const pageComes = () =>
  vi.spyOn(document, "readyState", "get").mockReturnValue("complete");
/** The page's own `load`: each file has arrived or failed. */
const pageLoads = () => window.dispatchEvent(new Event("load"));
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

const ended = vi.fn();
/** The app says it runs. */
const runs = () => window.__frappStarted!(ended);

/** What this page's script listens to, which goes with the page. */
let heard: (() => void)[] = [];
for (const on of [window, document]) {
  const listen = on.addEventListener.bind(on);
  vi.spyOn(on, "addEventListener").mockImplementation(
    (
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      listen(type, listener, options);
      heard.push(() => on.removeEventListener(type, listener, options));
    },
  );
}

/** The page before goes, with its script. */
function leave() {
  heard.forEach((stop) => stop());
  heard = [];
  vi.clearAllTimers();
  delete window.__frappStarted;
}

/** One load of the page: the script runs before the page's files arrive. */
function open() {
  leave();
  document.body.innerHTML = "";
  for (const src of [FILE, OTHER]) {
    const script = document.createElement("script");
    // Not a type a browser would fetch, so nothing here loads by itself.
    script.type = "text/plain";
    script.src = src;
    document.body.append(script);
  }
  watchStart(START_SETTINGS);
}

/** A page whose app never started: nothing of it runs but this. */
describe("watchStart", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    localStorage.clear();
    answers = { [FILE]: "ok", [OTHER]: "ok", [PAGE]: "ok" };
    vi.spyOn(performance, "getEntriesByName").mockReturnValue([]);
    vi.stubGlobal("location", { href: PAGE, reload });
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, { signal, cache }: RequestInit) => {
        asked(url, cache);
        const answer = answers[url];
        if (answer === "down") return Promise.reject(new TypeError());
        if (answer === "hangs") {
          return new Promise((_resolve, reject) =>
            signal!.addEventListener("abort", () =>
              reject(new DOMException("", "AbortError")),
            ),
          );
        }
        return Promise.resolve(
          new Response("x".repeat(100), {
            status: answer === "gone" ? 404 : answer === "failing" ? 503 : 200,
          }),
        );
      }),
    );
  });
  afterEach(() => {
    leave();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.mocked(performance.getEntriesByName).mockRestore?.();
    pageComes();
  });

  it("does nothing to a start that works", async () => {
    open();
    fileArrives(FILE);
    runs();
    expect(ended).not.toHaveBeenCalled();
    fileArrives(OTHER);
    expect(ended).toHaveBeenCalledTimes(1);
    // A file the app asks for later is the app's own to miss.
    fileFails();
    pageLoads();
    await pass(120_000);
    expect(asked).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });

  it("knows the files that arrived before it could listen", () => {
    vi.spyOn(performance, "getEntriesByName").mockReturnValue([
      { initiatorType: "script", decodedBodySize: 9 } as never,
    ]);
    open();
    runs();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  // Paul, on a bad network: the desktop app stayed on the empty frame after
  // the connection was back, until it was closed.
  it("keeps asking for a file that didn't arrive, and puts it back once it does", async () => {
    answers[FILE] = "down";
    open();
    fileArrives(OTHER);
    const failed = tagOf(FILE);
    fileFails();
    pageLoads();
    await pass(60_000);
    expect(tagOf(FILE)).toBe(failed);
    expect(kept()).toMatchObject({ cause: "unreachable" });

    answers[FILE] = "ok";
    await pass(16_000);
    // A new tag for it, which the browser runs, in the same page.
    expect(tagOf(FILE)).not.toBe(failed);
    expect(document.querySelectorAll("script")).toHaveLength(2);
    runs();
    expect(ended).not.toHaveBeenCalled();
    fileArrives();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(kept()).toMatchObject({
      cause: "unreachable",
      helped: false,
      ended: Date.now(),
    });
    // The one that had arrived was asked for once.
    expect(asked.mock.calls.filter(([url]) => url === OTHER)).toHaveLength(1);
    await pass(120_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it("knows a file that failed before it could listen", async () => {
    vi.spyOn(performance, "getEntriesByName").mockImplementation((url) =>
      url === FILE
        ? [{ initiatorType: "script", decodedBodySize: 0 } as never]
        : [],
    );
    open();
    const failed = tagOf(FILE);
    pageLoads();
    await pass(0);
    expect(tagOf(FILE)).not.toBe(failed);
  });

  it("looks at once when the connection is back", async () => {
    answers[FILE] = "down";
    open();
    const failed = tagOf(FILE);
    fileFails();
    await pass(60_000);
    answers[FILE] = "ok";
    window.dispatchEvent(new Event("online"));
    await pass(0);
    expect(tagOf(FILE)).not.toBe(failed);
  });

  // Everything is asked for at once, so on a slow connection the last ones
  // wait their turn for long while the first are still coming.
  it("waits for a file as long as others keep arriving", async () => {
    answers[FILE] = "hangs";
    open();
    for (let second = 0; second < 60; second += 5) {
      await pass(5_000);
      fileArrives(OTHER);
    }
    expect(kept()).toBeNull();
    await pass(16_000);
    expect(kept()).toMatchObject({ cause: "unreachable" });
  });

  it("goes around a download that hangs", async () => {
    answers[FILE] = "hangs";
    open();
    fileArrives(OTHER);
    const hung = tagOf(FILE);
    await pass(26_000);
    expect(kept()).toMatchObject({ cause: "unreachable" });
    answers[FILE] = "ok";
    await pass(3_000);
    expect(asked).toHaveBeenCalledWith(FILE, "reload");
    // Nothing came of the page's own, so it isn't waited for.
    expect(tagOf(FILE)).not.toBe(hung);
  });

  it("reloads a page that doesn't start with its file put back", async () => {
    answers[FILE] = "down";
    open();
    fileFails();
    answers[FILE] = "ok";
    await pass(3_000);
    fileArrives(FILE);
    fileArrives(OTHER);
    await pass(12_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(kept()).toMatchObject({ cause: "unreachable", reloaded: true });

    open();
    fileArrives(FILE);
    fileArrives(OTHER);
    runs();
    expect(kept()).toMatchObject({ helped: false, ended: Date.now() });
  });

  it("remembers a press through its own reload", async () => {
    answers[FILE] = "gone";
    open();
    const button = document.createElement("button");
    button.setAttribute(START_RETRY_ATTRIBUTE, "");
    document.body.append(button);
    fileFails();
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await pass(1_000);
    expect(reload).toHaveBeenCalledTimes(1);

    open();
    fileArrives(FILE);
    fileArrives(OTHER);
    runs();
    expect(kept()).toMatchObject({ helped: true, ended: Date.now() });
  });

  it("stops putting back a file something on the device bars", async () => {
    open();
    fileArrives(OTHER);
    for (let time = 0; time < 5; time += 1) {
      fileFails();
      await pass(100);
    }
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never trades the page for the browser's error page", async () => {
    answers[PAGE] = "down";
    open();
    pageLoads();
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
    answers[PAGE] = "ok";
    await pass(30_000);
    expect(reload).toHaveBeenCalledTimes(1);
    // Over a copy that hangs partway, which a reload would go on waiting for.
    expect(asked).toHaveBeenLastCalledWith(PAGE, "reload");
  });

  it("leaves a page that is starting slowly alone", async () => {
    open();
    pageLoads();
    await pass(8_000);
    runs();
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });

  // The page's `load` came while the app's time to start was running, and
  // took the only timer with it.
  it("still helps a page whose load comes late", async () => {
    open();
    await pass(12_000);
    pageLoads();
    await pass(20_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  // Paul's network could cut every load of it, not only the first.
  it("keeps reloading a page that came cut short", async () => {
    pageCutShort();
    for (let load = 0; load < 5; load += 1) {
      open();
      // Neither `load` nor an error tells of it, only its files' arrival.
      fileArrives(FILE);
      fileArrives(OTHER);
      await pass(20_000);
    }
    expect(reload).toHaveBeenCalledTimes(5);
    expect(kept()).toMatchObject({ cause: "unreachable", reloads: 0 });

    // Whole at last, and still not starting: that isn't the network.
    pageComes();
    for (let load = 0; load < 3; load += 1) {
      open();
      pageLoads();
      await pass(60_000);
    }
    expect(reload).toHaveBeenCalledTimes(7);
  });

  describe("once the app has opened", () => {
    it("never reloads it, whatever is missing", async () => {
      answers[FILE] = "gone";
      open();
      fileArrives(OTHER);
      runs();
      fileFails();
      pageLoads();
      await pass(120_000);
      expect(reload).not.toHaveBeenCalled();
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it("still puts back a file that failed", async () => {
      answers[FILE] = "down";
      open();
      fileArrives(OTHER);
      const failed = tagOf(FILE);
      fileFails();
      runs();
      pageLoads();
      await pass(20_000);
      expect(ended).not.toHaveBeenCalled();
      answers[FILE] = "ok";
      await pass(20_000);
      expect(tagOf(FILE)).not.toBe(failed);
      fileArrives();
      expect(ended).toHaveBeenCalledTimes(1);
      expect(reload).not.toHaveBeenCalled();
    });

    /** Enough of it came for the app to open, and not for its page. */
    const openCutShort = () => {
      open();
      fileArrives(FILE);
      fileArrives(OTHER);
      runs();
    };

    it("reloads one whose page was cut short, twice at most", async () => {
      pageCutShort();
      for (let load = 0; load < 3; load += 1) {
        openCutShort();
        expect(ended).not.toHaveBeenCalled();
        await pass(20_000);
      }
      expect(reload).toHaveBeenCalledTimes(2);
      expect(ended).toHaveBeenCalledTimes(1);
      expect(kept()).toMatchObject({ cause: "unreachable", reloads: 2 });
    });

    it("leaves one someone has typed in", async () => {
      pageCutShort();
      openCutShort();
      const field = document.createElement("input");
      document.body.append(field);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await pass(60_000);
      expect(reload).not.toHaveBeenCalled();
      expect(ended).toHaveBeenCalledTimes(1);
      expect(kept()).toMatchObject({ cause: "unreachable" });
    });

    it("doesn't mind a font or a picture", async () => {
      open();
      const image = document.createElement("img");
      image.src = "https://app.frapp.live/_next/static/media/a.png";
      document.body.append(image);
      image.dispatchEvent(new Event("error"));
      pageLoads();
      runs();
      await pass(120_000);
      expect(asked).not.toHaveBeenCalled();
      expect(ended).toHaveBeenCalledTimes(1);
      expect(kept()).toBeNull();
    });
  });

  it.each([
    ["silent", "every file is here", () => {}],
    [
      "missing",
      "a file the server doesn't have",
      () => {
        answers[FILE] = "gone";
      },
    ],
  ] as const)(
    "stops after two reloads that didn't help: %s, %s",
    async (cause, _what, set) => {
      set();
      for (let load = 0; load < 3; load += 1) {
        open();
        pageLoads();
        await pass(60_000);
      }
      expect(reload).toHaveBeenCalledTimes(2);
      expect(kept()).toMatchObject({ cause, reloads: 2, reloaded: false });

      // Opened again by hand, it may try again.
      open();
      pageLoads();
      await pass(60_000);
      expect(reload).toHaveBeenCalledTimes(3);
    },
  );

  describe("on the app's frame", () => {
    const frame = () => document.querySelector(`[${START_ATTRIBUTE}]`)!;
    const says = () => frame().getAttribute(START_ATTRIBUTE);
    const sidebarHeld = () =>
      frame().querySelector("nav")!.hasAttribute("inert");
    const openFrame = () => {
      open();
      const drawn = document.createElement("div");
      drawn.setAttribute(START_ATTRIBUTE, "");
      drawn.innerHTML =
        "<nav></nav>" +
        ["slow", "offline", "broken"]
          .map(
            (note) =>
              `<p ${START_NOTE_ATTRIBUTE}="${note}"><button ${START_RETRY_ATTRIBUTE}></button></p>`,
          )
          .join("");
      document.body.append(drawn);
    };
    const press = () =>
      document
        .querySelector(`[${START_RETRY_ATTRIBUTE}]`)!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const trying = () => frame().hasAttribute(START_TRYING_ATTRIBUTE);

    it("says there is no connection, holds the sidebar, and answers Try again", async () => {
      answers[FILE] = "down";
      openFrame();
      fileArrives(OTHER);
      expect(says()).toBe("");
      const failed = tagOf(FILE);
      fileFails();
      await pass(60_000);
      expect(says()).toBe("offline");
      expect(sidebarHeld()).toBe(true);

      // It shows it heard, however fast the answer is no.
      press();
      await pass(500);
      expect(trying()).toBe(true);
      await pass(200);
      expect(trying()).toBe(false);

      answers[FILE] = "ok";
      press();
      await pass(0);
      expect(tagOf(FILE)).not.toBe(failed);
      fileArrives();
      runs();
      expect(says()).toBe("");
      expect(sidebarHeld()).toBe(false);
      expect(kept()).toMatchObject({ helped: true, ended: Date.now() });
    });

    it("leaves the sidebar to the gate's own card", () => {
      openFrame();
      fileArrives(OTHER);
      runs();
      // The gate's card takes the notes' place, and holds the rows itself.
      frame()
        .querySelectorAll(`[${START_NOTE_ATTRIBUTE}]`)
        .forEach((note) => note.remove());
      frame().querySelector("nav")!.toggleAttribute("inert", true);
      fileArrives(FILE);
      expect(ended).toHaveBeenCalledTimes(1);
      expect(sidebarHeld()).toBe(true);
    });

    it("says it is slow while a file is still coming, and leaves that up for the app", async () => {
      answers[FILE] = "hangs";
      openFrame();
      await pass(9_900);
      expect(says()).toBe("");
      await pass(1_000);
      expect(says()).toBe("slow");
      expect(sidebarHeld()).toBe(false);
      runs();
      pageLoads();
      expect(ended).toHaveBeenCalledTimes(1);
      expect(says()).toBe("slow");
    });

    it("never blames the network for a start that fails with everything here", async () => {
      for (let load = 0; load < 3; load += 1) {
        openFrame();
        pageLoads();
        await pass(60_000);
      }
      expect(says()).toBe("broken");
      press();
      expect(reload).toHaveBeenCalledTimes(3);
    });

    it("doesn't blame the network for a server that answers with an error", async () => {
      answers[FILE] = "failing";
      openFrame();
      fileArrives(OTHER);
      const failed = tagOf(FILE);
      fileFails();
      await pass(60_000);
      expect(says()).toBe("broken");
      answers[FILE] = "ok";
      await pass(20_000);
      expect(tagOf(FILE)).not.toBe(failed);
      expect(reload).not.toHaveBeenCalled();
    });

    it("reloads an app that runs but can't open for want of a file", async () => {
      answers[FILE] = "gone";
      openFrame();
      fileArrives(OTHER);
      fileFails();
      runs();
      await pass(1_000);
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });

  it("needs nothing from outside its own text", () => {
    leave();
    (0, eval)(watchStartScript());
    expect(window.__frappStarted).toBeTypeOf("function");
  });
});
