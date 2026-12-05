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

describe("a form that asks for a name first", () => {
  const form = (typed = "") =>
    `<form data-once><input name="typed" data-match="Burner Account" value="${typed}"><button class="btn" type="submit">Remove the start address</button></form>`;
  const parts = () => ({ field: doc.querySelector("input") as HTMLInputElement, button: doc.querySelector("button") as HTMLButtonElement });
  const type = (value: string) => {
    const { field } = parts();
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };

  it("keeps its button off until the name is typed out, and puts it off again when it no longer matches", () => {
    run(form());
    const { button } = parts();
    expect([button.disabled, button.classList.contains("off")]).toEqual([true, true]);
    for (const near of ["Burner", "burner account", "Burner Account 2"]) {
      type(near);
      expect(button.disabled, near).toBe(true);
    }
    type(" Burner Account ");
    expect([button.disabled, button.classList.contains("off")]).toEqual([false, false]);
    type("Burner Accoun");
    expect(button.disabled).toBe(true);
  });

  it("leaves the button on when the page arrives with the name already in the field", () => {
    run(form("Burner Account"));
    expect(parts().button.disabled).toBe(false);
  });
});
