// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  START_ATTRIBUTE,
  START_NOTE_ATTRIBUTE,
  START_RETRY_ATTRIBUTE,
  START_SETTINGS,
  STUCK_START_KEY,
  type StuckStart,
  watchStart,
  watchStartScript,
} from "./watch-start";

const PAGE = "https://app.frapp.live/chat";
const FILE = "https://app.frapp.live/_next/static/chunks/a.js";
const OTHER = "https://app.frapp.live/_next/static/chunks/b.js";

type Answer = "ok" | "down" | "gone" | "hangs";
/** What each address answers now. */
let answers: Record<string, Answer>;
const reload = vi.fn();
const asked = vi.fn();
const kept = () =>
  JSON.parse(
    localStorage.getItem(STUCK_START_KEY) ?? "null",
  ) as StuckStart | null;
const fileFails = (url = FILE) =>
  document
    .querySelector(`script[src="${url}"]`)!
    .dispatchEvent(new Event("error"));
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
          new Response("", { status: answer === "gone" ? 404 : 200 }),
        );
      }),
    );
  });
  afterEach(() => {
    leave();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does nothing to a start that works", async () => {
    open();
    runs();
    expect(ended).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("load"));
    expect(ended).toHaveBeenCalledTimes(1);
    // A file the app asks for later is the app's own to miss.
    fileFails();
    await pass(120_000);
    expect(asked).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });

  // Paul, on a bad network: the desktop app stayed on the empty frame after
  // the connection was back, until it was closed.
  it("keeps asking for a file that didn't arrive, and reloads once it does", async () => {
    answers[FILE] = "down";
    open();
    fileFails();
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(kept()).toMatchObject({ cause: "unreachable", reloaded: false });

    answers[FILE] = "ok";
    await pass(16_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(kept()).toMatchObject({ cause: "unreachable", reloaded: true });
    // The one that had arrived was asked for once.
    expect(asked.mock.calls.filter(([url]) => url === OTHER)).toHaveLength(1);
  });

  it("looks at once when the connection is back", async () => {
    answers[FILE] = "down";
    open();
    fileFails();
    await pass(60_000);
    answers[FILE] = "ok";
    window.dispatchEvent(new Event("online"));
    await pass(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("gives up on a download that hangs, and goes around it the next time", async () => {
    answers[FILE] = "hangs";
    open();
    await pass(26_000);
    expect(kept()).toMatchObject({ cause: "unreachable" });
    answers[FILE] = "ok";
    await pass(3_000);
    expect(asked).toHaveBeenCalledWith(FILE, "reload");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never trades the page for the browser's error page", async () => {
    answers[PAGE] = "down";
    open();
    fileFails();
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
    answers[PAGE] = "ok";
    await pass(16_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves a page that is starting slowly alone", async () => {
    open();
    window.dispatchEvent(new Event("load"));
    await pass(8_000);
    runs();
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });

  // React runs without a file, and stops for good where the file is needed.
  it("still gets the page whole when the app runs with a file missing", async () => {
    answers[FILE] = "down";
    open();
    fileFails();
    runs();
    window.dispatchEvent(new Event("load"));
    await pass(20_000);
    expect(ended).not.toHaveBeenCalled();
    answers[FILE] = "ok";
    await pass(20_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves a running app alone while one of its files is slow", async () => {
    open();
    runs();
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["silent", "a page cut short", () => {}],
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
        window.dispatchEvent(new Event("load"));
        await pass(60_000);
      }
      expect(reload).toHaveBeenCalledTimes(2);
      expect(kept()).toMatchObject({ cause, reloads: 2, reloaded: false });

      // Opened again by hand, it may try again.
      open();
      window.dispatchEvent(new Event("load"));
      await pass(60_000);
      expect(reload).toHaveBeenCalledTimes(3);
    },
  );

  describe("on the app's frame", () => {
    const frame = () => document.querySelector(`[${START_ATTRIBUTE}]`)!;
    const says = () => frame().getAttribute(START_ATTRIBUTE);
    const openFrame = () => {
      open();
      const drawn = document.createElement("div");
      drawn.setAttribute(START_ATTRIBUTE, "");
      drawn.innerHTML = ["slow", "offline", "broken"]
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

    it("says there is no connection, and answers Try again", async () => {
      answers[FILE] = "down";
      openFrame();
      expect(says()).toBe("");
      fileFails();
      await pass(60_000);
      expect(says()).toBe("offline");
      answers[FILE] = "ok";
      press();
      await pass(0);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("says it is slow while a file is still coming, and leaves that up for the app", async () => {
      answers[FILE] = "hangs";
      openFrame();
      await pass(9_900);
      expect(says()).toBe("");
      await pass(1_000);
      expect(says()).toBe("slow");
      runs();
      window.dispatchEvent(new Event("load"));
      expect(ended).toHaveBeenCalledTimes(1);
      expect(says()).toBe("slow");
    });

    it("never blames the network for a start that fails with everything here", async () => {
      for (let load = 0; load < 3; load += 1) {
        openFrame();
        window.dispatchEvent(new Event("load"));
        await pass(60_000);
      }
      expect(says()).toBe("broken");
      press();
      expect(reload).toHaveBeenCalledTimes(3);
    });
  });

  it("needs nothing from outside its own text", () => {
    leave();
    (0, eval)(watchStartScript());
    expect(window.__frappStarted).toBeTypeOf("function");
  });
});
