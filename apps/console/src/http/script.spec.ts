// @vitest-environment jsdom
/// <reference lib="dom" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SCRIPT } from "./script.js";

/**
 * The page half of a page updating by itself, run as a browser runs it:
 * the console's one script over a page's markup, with the stream and the
 * page's own address answered here. The server half (who is told what) is
 * in mcp.spec.ts and github-copy.spec.ts.
 */

class FakeSource {
  static made: FakeSource[] = [];
  readyState = 0;
  private readonly heard = new Map<string, ((event: { data: string }) => void)[]>();
  constructor(readonly url: string) {
    FakeSource.made.push(this);
  }
  addEventListener(name: string, listener: (event: { data: string }) => void) {
    this.heard.set(name, [...(this.heard.get(name) ?? []), listener]);
  }
  close() {
    this.readyState = 2;
  }
  emit(name: string, data: unknown = {}, readyState?: number) {
    if (readyState !== undefined) this.readyState = readyState;
    for (const listener of this.heard.get(name) ?? []) listener({ data: JSON.stringify(data) });
  }
  static last() {
    return FakeSource.made.at(-1) as FakeSource;
  }
}

/** A page as `shell()` draws one: its pane, its header with the live state, and its body. */
const page = (body: string, title = "Issue 6") =>
  `<main class="pane" data-live-areas="issues,agents"><div class="hd"><h1>${title}</h1>` +
  `<span class="lv mid" data-page-live hidden><span class="dot"></span><span></span></span></div><div class="col">${body}</div></main>`;

// The page's own document and window, as jsdom gives them: this is the one spec that runs in a browser.
const doc = globalThis.document;
const win = globalThis.window;

let answer: { status: number; html: string; redirected?: boolean };
const reload = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.made = [];
  reload.mockReset();
  answer = { status: 200, html: "" };
  vi.stubGlobal("EventSource", FakeSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ status: answer.status, ok: answer.status < 400, redirected: answer.redirected ?? false, text: async () => `<!doctype html><html><head><title>New</title></head><body>${answer.html}</body></html>` })),
  );
  Object.defineProperty(win, "location", { configurable: true, value: { href: "http://console.test/issues/6", reload } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  doc.body.innerHTML = "";
});

const run = (html: string) => {
  doc.body.innerHTML = html;
  new Function(SCRIPT)();
  return FakeSource.last();
};
/** Lets the 250 ms wait, the fetch and the swap happen. */
const settle = async () => {
  await vi.advanceTimersByTimeAsync(300);
  await vi.advanceTimersByTimeAsync(10);
};
const text = () => doc.querySelector("main .col")?.textContent;

describe("a page that updates by itself", () => {
  it("listens to its own areas, and swaps in its new pane when told something changed", async () => {
    const source = run(page("<p>Backlog</p>"));
    expect(source.url).toBe("/live?areas=issues%2Cagents");
    source.emit("open", {}, 1);
    answer.html = page("<p>In progress</p>");
    source.emit("changed", { areas: ["issues"] });
    await settle();
    expect(text()).toBe("In progress");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reads itself on the first open too, so a change made while it loaded is not missed", async () => {
    const source = run(page("<p>Old</p>"));
    answer.html = page("<p>Changed while loading</p>");
    source.emit("open", {}, 1);
    await settle();
    expect(text()).toBe("Changed while loading");
  });

  it("keeps sections as the person left them, open or closed, though they have no id", async () => {
    const body = `<details class="fin"><summary>2 closed</summary>x</details><details class="ep" open><summary>Epic</summary>y</details><p>v1</p>`;
    const source = run(page(body));
    source.emit("open", {}, 1);
    await settle();
    const [fin, ep] = [...doc.querySelectorAll("main details")] as HTMLDetailsElement[];
    (fin as HTMLDetailsElement).open = true;
    (ep as HTMLDetailsElement).open = false;
    answer.html = page(body.replace("v1", "v2"));
    source.emit("changed", { areas: ["issues"] });
    await settle();
    expect(text()).toContain("v2");
    const [finAfter, epAfter] = [...doc.querySelectorAll("main details")] as HTMLDetailsElement[];
    expect(finAfter?.open).toBe(true);
    expect(epAfter?.open).toBe(false);
  });

  it("holds the swap while something is typed, and keeps a sent form from being sent again", async () => {
    const source = run(page(`<form data-once><textarea name="text"></textarea><button type="submit">Comment</button></form><p>v1</p>`));
    source.emit("open", {}, 1);
    await settle();
    (doc.querySelector("textarea") as HTMLTextAreaElement).value = "half typed";
    answer.html = page(`<form data-once><textarea name="text"></textarea><button type="submit">Comment</button></form><p>v2</p>`);
    source.emit("changed", { areas: ["issues"] });
    await settle();
    expect(text()).toContain("v1");
    expect((doc.querySelector("textarea") as HTMLTextAreaElement).value).toBe("half typed");
    // A sent form is busy too, whatever it holds.
    (doc.querySelector("textarea") as HTMLTextAreaElement).value = "";
    (doc.querySelector("form") as HTMLFormElement).dataset.sent = "1";
    doc.dispatchEvent(new Event("click"));
    await vi.advanceTimersByTimeAsync(10);
    expect(text()).toContain("v1");
  });

  it("does not reload over typing when the page cannot be fetched, and shrugs off a blip", async () => {
    const source = run(page(`<textarea name="text"></textarea>`));
    source.emit("open", {}, 1);
    await settle();
    (doc.querySelector("textarea") as HTMLTextAreaElement).value = "half typed";
    answer = { status: 503, html: "" };
    source.emit("changed", { areas: ["issues"] });
    await settle();
    answer = { status: 200, html: "", redirected: true };
    source.emit("changed", { areas: ["issues"] });
    await settle();
    expect(reload).not.toHaveBeenCalled();
    // Once nothing would be lost, the signed-out page loads whole.
    (doc.querySelector("textarea") as HTMLTextAreaElement).value = "";
    doc.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(10);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("says nothing while live, Reconnecting after a few seconds down, and Not live after half a minute", async () => {
    const source = run(page("<p>x</p>"));
    const state = doc.querySelector("[data-page-live]") as HTMLElement;
    source.emit("open", {}, 1);
    expect(state.hidden).toBe(true);
    // The browser's own retries after a drop: readyState stays 0.
    source.emit("error", {}, 0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(state.hidden).toBe(true);
    source.emit("error", {}, 0);
    await vi.advanceTimersByTimeAsync(1500);
    expect(state.hidden).toBe(false);
    expect(state.textContent).toBe("Reconnecting…");
    await vi.advanceTimersByTimeAsync(30000);
    expect(state.textContent).toBe("Not live");
    source.emit("open", {}, 1);
    expect(state.hidden).toBe(true);
  });

  it("swaps the sidebar's agents in with the list where it was scrolled, fading its foot only while more is below", async () => {
    const side = (rows: string) =>
      `<nav class="sd"><div class="nv" data-sidebar><div class="sbp"></div><div class="sba"><a class="sbh" href="/agents">Agents</a><div class="sbl">${rows}</div></div></div></nav>`;
    const source = run(side("<a class=\"sbr\">A</a>") + page("<p>x</p>"));
    source.emit("open", {}, 1);
    await settle();
    (doc.querySelector(".sbl") as HTMLElement).scrollTop = 120;
    answer.html = side("<a class=\"sbr\">B</a>") + page("<p>x</p>");
    // jsdom lays nothing out: the new list says it holds 400px in a 200px window.
    const proto = win.HTMLElement.prototype;
    vi.spyOn(proto, "scrollHeight", "get").mockReturnValue(400);
    vi.spyOn(proto, "clientHeight", "get").mockReturnValue(200);
    source.emit("changed", { areas: ["agents"] });
    await settle();
    const list = doc.querySelector(".sbl") as HTMLElement;
    expect(list.textContent).toBe("B");
    expect(list.scrollTop).toBe(120);
    expect(list.classList.contains("more")).toBe(true);
    // The same sidebar again is left alone, fade and all.
    source.emit("changed", { areas: ["agents"] });
    await settle();
    expect(doc.querySelector(".sbl")).toBe(list);
    // At the foot, no fade.
    list.scrollTop = 200;
    list.dispatchEvent(new Event("scroll"));
    expect(list.classList.contains("more")).toBe(false);
  });

  it("keeps trying after the console refuses it, and says Not live meanwhile", async () => {
    run(page("<p>x</p>"));
    for (let tries = 0; tries < 6; tries += 1) {
      FakeSource.last().emit("error", {}, 2);
      await vi.advanceTimersByTimeAsync(60_000);
    }
    expect(FakeSource.made.length).toBeGreaterThan(6);
    expect((doc.querySelector("[data-page-live]") as HTMLElement).textContent).toBe("Not live");
  });
});

describe("every press shows it is working, and is sent once (#7022)", () => {
  /** How many sends got past the page: a listener on the form itself hears only a send nothing cancelled first. */
  let heard = 0;
  const stay = (event: Event) => event.preventDefault();
  beforeEach(() => {
    heard = 0;
    // jsdom cannot go to another page: the press is stopped after the script has heard it.
    win.addEventListener("click", stay);
  });
  afterEach(() => win.removeEventListener("click", stay));
  const form = () => doc.querySelector("form") as HTMLFormElement;
  const press = (submitter?: HTMLElement | null) => {
    const event = new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: submitter ?? null });
    form().dispatchEvent(event);
    return event;
  };
  const listen = () => form().addEventListener("submit", () => (heard += 1));
  const click = (node: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    node.dispatchEvent(event);
    return event;
  };
  const line = () => doc.querySelector("body > .ld");

  it("marks any form's pressed button working, data-once or not, and two sends in one tick send once", () => {
    run(page(`<form method="post" action="/issues/6/release"><button class="btn" type="submit" name="go" value="1">Release</button><button class="btn gh" type="submit">Other</button></form>`));
    listen();
    const [release, other] = [...doc.querySelectorAll("button")];
    expect(press(release).defaultPrevented).toBe(false);
    expect(press(release).defaultPrevented).toBe(true);
    expect(heard).toBe(1);
    expect(form().dataset.sent).toBe("1");
    // The pressed button and every other button of its form take no press; none is disabled, so the pressed one's value is still sent.
    for (const button of [release, other]) {
      expect(button?.classList.contains("bsy")).toBe(true);
      expect(button?.getAttribute("aria-busy")).toBe("true");
      expect((button as HTMLButtonElement).disabled).toBe(false);
    }
  });

  it("shows the moving line only after 120 ms, so a fast page never draws it", async () => {
    run(page(`<form method="post" action="/x"><button type="submit">Go</button></form>`));
    press();
    await vi.advanceTimersByTimeAsync(110);
    expect(line()?.classList.contains("on") ?? false).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    expect(line()?.classList.contains("on")).toBe(true);
    expect(line()?.getAttribute("aria-hidden")).toBe("true");
  });

  it("says Still working after 8 s, and gives the press back with No answer after 30 s", async () => {
    run(page(`<form method="post" action="/x"><button type="submit" title="Answer">Go</button></form>`));
    listen();
    const button = doc.querySelector("button") as HTMLButtonElement;
    press(button);
    await vi.advanceTimersByTimeAsync(8000);
    expect(button.title).toBe("Still working");
    await vi.advanceTimersByTimeAsync(22000);
    expect(button.classList.contains("bsy")).toBe(false);
    expect(button.title).toBe("Answer");
    expect(form().dataset.sent).toBeUndefined();
    expect(line()?.classList.contains("on")).toBe(false);
    const said = button.nextElementSibling;
    expect(said?.getAttribute("role")).toBe("status");
    expect(said?.textContent).toBe("No answer. Try again.");
    // It can be pressed again, and the old line goes.
    expect(press(button).defaultPrevented).toBe(false);
    expect(heard).toBe(2);
    expect(doc.querySelector(".nans")).toBeNull();
  });

  it("leaves a send another handler took over alone, and a form that opens another tab", () => {
    run(page(`<form method="post" action="/x"><button type="submit">Go</button></form><form method="get" action="/y" target="_blank"><button type="submit">New tab</button></form>`));
    form().addEventListener("submit", (event) => event.preventDefault());
    press();
    expect(form().dataset.sent).toBeUndefined();
    expect(doc.querySelector(".bsy")).toBeNull();
    const tab = doc.querySelectorAll("form")[1] as HTMLFormElement;
    tab.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    expect(tab.dataset.sent).toBeUndefined();
  });

  it("marks a link that leaves the page, and refuses a second click on it", () => {
    run(page(`<a class="btn" href="/issues/7/start?confirm=1">Start</a>`));
    const link = doc.querySelector("a") as HTMLAnchorElement;
    let followed = 0;
    link.addEventListener("click", (event) => {
      if (!event.defaultPrevented) followed += 1;
    });
    click(link);
    expect(link.classList.contains("bsy")).toBe(true);
    expect(link.getAttribute("aria-busy")).toBe("true");
    expect(click(link).defaultPrevented).toBe(true);
    expect(followed).toBe(1);
  });

  it.each([
    ["a modified click", `<a href="/issues/7">x</a>`, { metaKey: true }],
    ["a Ctrl click", `<a href="/issues/7">x</a>`, { ctrlKey: true }],
    ["a Shift click", `<a href="/issues/7">x</a>`, { shiftKey: true }],
    ["an Alt click", `<a href="/issues/7">x</a>`, { altKey: true }],
    ["a middle click", `<a href="/issues/7">x</a>`, { button: 1 }],
    ["a new tab", `<a href="/issues/7" target="_blank">x</a>`, {}],
    ["a download", `<a href="/export.csv" download>x</a>`, {}],
    ["a place on this page", `<a href="#top">x</a>`, {}],
    ["the same page with a place", `<a href="${new URL(doc.URL).pathname}#m4">x</a>`, {}],
    ["another site", `<a href="https://github.com/frapplive/Frapp/pull/1">x</a>`, {}],
    ["the Find opener", `<a href="/find" data-find="all">x</a>`, {}],
  ])("leaves %s alone", (_name, html, init) => {
    run(page(html as string));
    click(doc.querySelector("a") as Element, init as MouseEventInit);
    expect(doc.querySelector(".bsy")).toBeNull();
  });

  it("leaves a link press another handler took over alone", () => {
    run(page(`<a href="/issues/7">x</a>`));
    const link = doc.querySelector("a") as HTMLAnchorElement;
    link.addEventListener("click", (event) => event.preventDefault());
    click(link);
    expect(link.classList.contains("bsy")).toBe(false);
  });

  it("keeps a data-once write sent after 30 s, so a second press cannot repeat it", async () => {
    run(page(`<form method="post" action="/issues/6/start" data-once><button type="submit">Start</button></form>`));
    listen();
    const button = doc.querySelector("button") as HTMLButtonElement;
    press(button);
    await vi.advanceTimersByTimeAsync(30000);
    expect(button.nextElementSibling?.textContent).toBe("No answer yet. Reload to see whether it went through.");
    expect(line()?.classList.contains("on")).toBe(false);
    expect(press(button).defaultPrevented).toBe(true);
    expect(heard).toBe(1);
  });

  it("sends a longer box on Ctrl+Enter or Cmd+Enter, where Enter breaks a line", () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
    run(page(`<form method="post" action="/issues/6/comment"><textarea name="text" data-send-keys></textarea></form>`));
    const key = (init: KeyboardEventInit) => (doc.querySelector("textarea") as HTMLTextAreaElement).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    key({ key: "Enter" });
    expect(submit).not.toHaveBeenCalled();
    // Each run of the script in this file adds its listener to the one document, so only whether it was sent is counted.
    key({ key: "Enter", ctrlKey: true });
    expect(submit).toHaveBeenCalled();
    submit.mockClear();
    key({ key: "Enter", metaKey: true });
    expect(submit).toHaveBeenCalled();
  });

  it("sends once, marked, in a browser without requestSubmit", () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    run(page(`<form method="post" action="/issues/6/comment"><textarea name="text" data-send-keys></textarea><button type="submit">Comment</button></form>`));
    Object.defineProperty(form(), "requestSubmit", { configurable: true, value: undefined });
    const box = doc.querySelector("textarea") as HTMLTextAreaElement;
    const send = () => box.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", ctrlKey: true }));
    send();
    send();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(form().dataset.sent).toBe("1");
    expect(doc.querySelector("button")?.classList.contains("bsy")).toBe(true);
  });

  it("leaves a button that is not a form's, and a menu, alone", () => {
    run(page(`<button class="ib cp" type="button">Copy</button><details class="menu"><summary class="ib">More</summary></details>`));
    click(doc.querySelector("button.cp") as Element);
    click(doc.querySelector("summary") as Element);
    expect(doc.querySelector(".bsy")).toBeNull();
  });

  it("gives everything back on a page come back to with Back", async () => {
    run(page(`<form method="post" action="/x"><button type="submit">Go</button></form><a href="/issues/7">Issue</a>`));
    press();
    click(doc.querySelector("a") as Element);
    await vi.advanceTimersByTimeAsync(200);
    win.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    expect(doc.querySelectorAll(".bsy").length).toBeGreaterThan(0);
    win.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(doc.querySelector(".bsy, [aria-busy]")).toBeNull();
    expect(form().dataset.sent).toBeUndefined();
    expect(line()?.classList.contains("on")).toBe(false);
  });

  it("holds the live refresh while a link press is on its way, so the mark is not swapped away", async () => {
    const source = run(page(`<a class="r" href="/issues/7">Issue</a><p>v1</p>`));
    source.emit("open", {}, 1);
    await settle();
    click(doc.querySelector("a") as Element);
    answer.html = page(`<a class="r" href="/issues/7">Issue</a><p>v2</p>`);
    source.emit("changed", { areas: ["issues"] });
    await settle();
    expect(text()).toContain("v1");
    expect(doc.querySelector("a.bsy")).not.toBeNull();
  });

  it("sends a form the script sends itself through one helper, so it is marked and sent once", () => {
    // The one `.submit()` left is the helper's own, for a browser without requestSubmit.
    expect(SCRIPT.match(/\.submit\(\)/g)).toHaveLength(1);
    expect(SCRIPT).toMatch(/function sendForm\(form\) \{[^}]*requestSubmit[^]*?form\.submit\(\);\n {2}\}/);
  });
});

describe("the line that says how a write ended (#7027)", () => {
  const notice = (kind: "go" | "stay") =>
    page("<p>Body</p>") +
    `<div class="ntc${kind === "stay" ? " bad" : ""}" role="status" data-notice="${kind}"><span class="fx">Comment added</span><button type="button" data-notice-close>x</button></div>`;
  const replaced = vi.fn();
  beforeEach(() => {
    replaced.mockReset();
    Object.defineProperty(win, "location", { configurable: true, value: { href: "http://console.test/issues/6?done=commented&n=6&again=1#comments", reload } });
    vi.spyOn(win.history, "replaceState").mockImplementation(replaced);
  });

  it("takes its code and numbers off the address at once, keeping the rest", () => {
    run(notice("go"));
    expect(replaced).toHaveBeenCalledWith(win.history.state, "", "/issues/6#comments");
  });

  it("lets a done line go by itself after about six seconds", async () => {
    run(notice("go"));
    await vi.advanceTimersByTimeAsync(5_900);
    expect(doc.querySelector(".ntc")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    expect(doc.querySelector(".ntc")).toBeNull();
  });

  it("keeps a refused line until it is closed", async () => {
    run(notice("stay"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(doc.querySelector(".ntc")).not.toBeNull();
    (doc.querySelector("[data-notice-close]") as HTMLButtonElement).click();
    expect(doc.querySelector(".ntc")).toBeNull();
  });
});

describe("a page come back to with Back (#7027)", () => {
  it("gives its forms fresh one-time values, so a new press is a new write", () => {
    run(page(`<form method="post" action="/issues/6/comment"><input type="hidden" name="once" value="spent-value-spent-value"><button>Comment</button></form>`));
    const field = doc.querySelector("input[name=once]") as HTMLInputElement;
    win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(field.value).not.toBe("spent-value-spent-value");
    expect(field.value).toMatch(/^[A-Za-z0-9_-]{24}$/);
  });
});

describe("Find keyboard shortcut", () => {
  const added: { type: string; listener: EventListenerOrEventListenerObject; options?: boolean | AddEventListenerOptions }[] = [];
  afterEach(() => {
    for (const { type, listener, options } of added.splice(0)) doc.removeEventListener(type, listener, options);
  });

  const findMarkup = () =>
    `<nav class="sd"><div class="mid acts"><a class="fld" href="/find" data-find="all"><span class="fx">Find</span><span class="kbd" aria-hidden="true">Ctrl+K</span></a></div></nav>` +
    page(`<textarea name="text"></textarea>`) +
    `<dialog id="find"><form role="search"><input name="q" type="search"><button type="button" data-close>esc</button></form><div class="kinds"><button type="button" data-kind="all">All</button></div><div id="find-list"></div></dialog>`;

  const mountFind = () => {
    doc.body.innerHTML = findMarkup();
    const dialog = doc.getElementById("find") as HTMLDialogElement;
    const showModal = vi.fn(() => {
      dialog.open = true;
    });
    const close = vi.fn(() => {
      dialog.open = false;
    });
    Object.defineProperty(dialog, "showModal", { configurable: true, value: showModal });
    Object.defineProperty(dialog, "close", { configurable: true, value: close });
    const originalAdd = doc.addEventListener.bind(doc);
    vi.spyOn(doc, "addEventListener").mockImplementation((type, listener, options) => {
      added.push({ type, listener, options });
      return originalAdd(type, listener, options);
    });
    new Function(SCRIPT)();
    return { dialog, showModal };
  };

  it("opens Find on Ctrl+K (non-Apple), ignores bare /, Cmd+K, and Ctrl+Alt+K", () => {
    const { dialog, showModal } = mountFind();
    const slash = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "/" });
    expect(doc.body.dispatchEvent(slash)).toBe(true);
    expect(showModal).not.toHaveBeenCalled();

    const altGr = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "k", ctrlKey: true, altKey: true });
    expect(doc.body.dispatchEvent(altGr)).toBe(true);
    expect(showModal).not.toHaveBeenCalled();

    const cmdK = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "k", metaKey: true });
    expect(doc.body.dispatchEvent(cmdK)).toBe(true);
    expect(showModal).not.toHaveBeenCalled();

    const ctrlK = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "k", ctrlKey: true });
    expect(doc.body.dispatchEvent(ctrlK)).toBe(false);
    expect(showModal).toHaveBeenCalledTimes(1);

    dialog.open = false;
    showModal.mockClear();
    const textarea = doc.querySelector("textarea") as HTMLTextAreaElement;
    const upperCtrlK = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "K", ctrlKey: true });
    expect(textarea.dispatchEvent(upperCtrlK)).toBe(false);
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it("uses Cmd+K and updates the Find shortcut badge to ⌘K on Apple devices without hijacking Ctrl+K", () => {
    vi.stubGlobal("navigator", { ...win.navigator, platform: "MacIntel" });
    const { showModal } = mountFind();
    expect(doc.querySelector("[data-find] .kbd")?.textContent).toBe("⌘K");

    const textarea = doc.querySelector("textarea") as HTMLTextAreaElement;
    const ctrlK = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "k", ctrlKey: true });
    expect(textarea.dispatchEvent(ctrlK)).toBe(true);
    expect(showModal).not.toHaveBeenCalled();

    const cmdAltK = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "k", metaKey: true, altKey: true });
    expect(doc.body.dispatchEvent(cmdAltK)).toBe(true);
    expect(showModal).not.toHaveBeenCalled();

    const cmdK = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "K", metaKey: true });
    expect(textarea.dispatchEvent(cmdK)).toBe(false);
    expect(showModal).toHaveBeenCalledTimes(1);
  });
});
