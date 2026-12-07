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

describe("the Hub's channel (#6948)", () => {
  const channel = (log: string) =>
    page(
      `<div class="chat" data-chat><div class="chat-log" data-chat-log>${log}</div><div data-chat-why></div>` +
        `<form method="post" action="/hub/dev" class="cmp" data-chat-composer data-people="octo-owner octo-other"><input type="hidden" name="csrf" value="t"><input type="hidden" name="once" value="the-page-drew-this-one">` +
        `<div class="cmp-box"><textarea class="cmp-in" name="text"></textarea><button class="cmp-go" type="submit">Send</button></div><div class="cmp-menu" hidden></div></form></div>`,
      "#dev",
    );
  const field = () => doc.querySelector("textarea") as HTMLTextAreaElement;
  const key = (init: KeyboardEventInit) => field().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  const type = (value: string) => {
    field().value = value;
    field().setSelectionRange(value.length, value.length);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  };
  /** What the console answers a post with, and every request the page made. */
  let posted: { url: string; body: string }[] = [];
  let reply: { status: number; json: unknown } = { status: 201, json: { id: 7, href: "/hub/dev#m7" } };
  beforeEach(() => {
    posted = [];
    reply = { status: 201, json: { id: 7, href: "/hub/dev#m7" } };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, options?: { method?: string; body?: URLSearchParams }) => {
        if (options?.method === "POST") {
          posted.push({ url, body: String(options.body) });
          return { status: reply.status, ok: reply.status < 400, redirected: false, json: async () => reply.json };
        }
        if (url.startsWith("/find.json")) {
          posted.push({ url, body: "" });
          return { status: 200, ok: true, json: async () => ({ results: [{ number: 6948, title: "The Hub is the chat", symbol: "idle", word: "Backlog" }] }) };
        }
        return { status: answer.status, ok: answer.status < 400, redirected: false, text: async () => `<!doctype html><html><head><title>New</title></head><body>${answer.html}</body></html>` };
      }),
    );
  });

  it("sends on Enter, Ctrl+Enter and Cmd+Enter, breaks a line on Shift+Enter, and leaves a word being composed alone", async () => {
    run(channel(""));
    type("first line");
    expect(key({ key: "Enter", shiftKey: true })).toBe(true);
    expect(key({ key: "Enter", isComposing: true })).toBe(true);
    expect(posted).toHaveLength(0);
    expect(key({ key: "Enter" })).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    type("second");
    key({ key: "Enter", ctrlKey: true });
    type("third");
    key({ key: "Enter", metaKey: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(posted.map((one) => new URLSearchParams(one.body).get("text"))).toEqual(["first line", "second", "third"]);
    expect(posted.every((one) => one.url.endsWith("/hub/dev") && new URLSearchParams(one.body).get("csrf") === "t")).toBe(true);
    // An empty box sends nothing.
    key({ key: "Enter" });
    expect(posted).toHaveLength(3);
  });

  it("draws a message at once, quiet until it is kept, and keeps a failed one with Retry and Delete", async () => {
    run(channel(`<p class="hb-none">No messages yet.</p>`));
    type("hello there");
    key({ key: "Enter" });
    const item = doc.querySelector("[data-local]") as HTMLElement;
    expect(item.textContent).toContain("hello there");
    expect(item.classList.contains("pend")).toBe(true);
    expect(doc.querySelector(".hb-none")).toBeNull();
    expect(field().value).toBe("");
    await vi.advanceTimersByTimeAsync(0);
    expect(item.classList.contains("pend")).toBe(false);
    expect(item.dataset.id).toBe("7");

    reply = { status: 422, json: { problem: "That looks like it holds a token or a key." } };
    type("my key");
    key({ key: "Enter" });
    await vi.advanceTimersByTimeAsync(0);
    const failed = [...doc.querySelectorAll("[data-local]")].at(-1) as HTMLElement;
    expect(failed.classList.contains("fail")).toBe(true);
    expect(failed.textContent).toContain("Not sent: That looks like it holds a token or a key.");
    expect(field().value).toBe("my key");
    reply = { status: 201, json: { id: 8 } };
    (failed.querySelector("button") as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(posted.map((one) => new URLSearchParams(one.body).get("text"))).toEqual(["hello there", "my key", "my key"]);
    expect(field().value).toBe("");
    expect(doc.querySelectorAll(".fail")).toHaveLength(0);
    // Each message has its own one-time value, never the one the page drew, and Retry sends the failed message's again (#7027).
    const values = posted.map((one) => new URLSearchParams(one.body).get("once"));
    expect(values.every((value) => /^[A-Za-z0-9_-]{24}$/.test(value ?? ""))).toBe(true);
    expect(values[0]).not.toBe(values[1]);
    expect(values[2]).toBe(values[1]);
  });

  it("says at once that Claude is being asked under a message that asks it, with a clock that counts, and nothing under one that does not (#7024)", async () => {
    run(channel(""));
    type("just a note to the team");
    key({ key: "Enter" });
    const plain = doc.querySelector("[data-local]") as HTMLElement;
    expect(plain.querySelector("[data-asking]")).toBeNull();
    type("@Claude what is next?");
    key({ key: "Enter" });
    const asked = [...doc.querySelectorAll("[data-local]")].at(-1) as HTMLElement;
    const line = asked.querySelector("[data-asking]") as HTMLElement;
    expect(line.textContent).toBe("Asking Claude \u00b7 0:00");
    expect(line.querySelector(".s.run")?.getAttribute("aria-label")).toBe("Asking Claude");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(line.textContent).toBe("Asking Claude \u00b7 0:03");
    // A failed send is not being asked: the line goes, and Retry and Delete stay.
    reply = { status: 422, json: { problem: "No." } };
    type("@claude again");
    key({ key: "Enter" });
    await vi.advanceTimersByTimeAsync(0);
    const failed = [...doc.querySelectorAll("[data-local]")].at(-1) as HTMLElement;
    expect(failed.querySelector("[data-asking]")).toBeNull();
    expect(failed.textContent).toContain("Not sent: No.");
    // An e-mail address is not an @Claude.
    reply = { status: 201, json: { id: 9 } };
    type("write to a@claude.ai");
    key({ key: "Enter" });
    expect(([...doc.querySelectorAll("[data-local]")].at(-1) as HTMLElement).querySelector("[data-asking]")).toBeNull();
  });

  it("keeps a Details or Show more the reader opened open when the log is swapped, and counts a server clock on this browser's own time (#7024)", async () => {
    const reply = (ago: number) =>
      `<div class="hb-rp" id="m2"><p class="hb-tx">Short.</p><details class="hb-dt"><summary>Details</summary><p>more</p></details></div>` +
      `<div class="hb-st" id="m3"><span>Answering \u00b7 Account A \u00b7 <span class="clk" data-ago="${ago}">0:${String(ago).padStart(2, "0")}</span></span></div>`;
    const source = run(channel(reply(5)));
    source.emit("open", {}, 1);
    await settle();
    (doc.querySelector(".hb-dt") as HTMLDetailsElement).open = true;
    answer.html = channel(reply(9) + `<div class="ml" id="m4">new</div>`);
    source.emit("changed", { areas: ["talk"] });
    await settle();
    expect(doc.querySelector("[data-chat-log]")?.textContent).toContain("new");
    expect((doc.querySelector(".hb-dt") as HTMLDetailsElement).open).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    // Counted from the 9 seconds the server said, whatever the browser's clock reads.
    expect(doc.querySelector(".clk")?.textContent).toMatch(/^0:1[01]$/);
  });

  it("marks a follow-up in the composer while its window is open, and an @Claude while it is typed, and draws the asking line for either (#7024 part 2)", async () => {
    /** The channel with the composer as the server draws it: the Claude mark, and the window's seconds left when there is one. */
    const following = (left: number | null, log = "") =>
      page(
        `<div class="chat" data-chat><div class="chat-log" data-chat-log>${log}</div><div data-chat-why></div>` +
          `<form method="post" action="/hub/dev" class="cmp" data-chat-composer data-people=""${left === null ? "" : ` data-follow-left="${left}"`}><input type="hidden" name="csrf" value="t">` +
          `<span class="cmp-to" data-chat-to${left === null ? " hidden" : ""}>Claude</span>` +
          `<div class="cmp-box"><textarea class="cmp-in" name="text" placeholder="${left === null ? "Message #dev" : "Reply to Claude"}" data-placeholder="Message #dev"></textarea><button class="cmp-go" type="submit">Send</button></div><div class="cmp-menu" hidden></div></form></div>`,
        "#dev",
      );
    const mark = () => doc.querySelector("[data-chat-to]") as HTMLElement;
    const source = run(following(600, `<div class="ml" id="m1">old</div>`));
    expect(mark().hidden).toBe(false);
    expect(field().placeholder).toBe("Reply to Claude");
    // A swap that no longer says the window is open (someone else wrote) shuts it at once.
    source.emit("open", {}, 1);
    await settle();
    answer.html = following(null, `<div class="ml" id="m1">old</div><div class="ml" id="m2">from someone else</div>`);
    source.emit("changed", { areas: ["talk"] });
    await settle();
    expect(mark().hidden).toBe(true);
    expect(field().placeholder).toBe("Message #dev");
    // Typing @Claude shows the mark; taking it out hides it again.
    type("@Claude are you there?");
    expect(mark().hidden).toBe(false);
    type("never mind");
    expect(mark().hidden).toBe(true);
    // Open again: a follow-up is sent with the asking line, and the window then shuts until Claude answers again.
    answer.html = following(300, `<div class="ml" id="m1">old</div>`);
    source.emit("changed", { areas: ["talk"] });
    await settle();
    expect(mark().hidden).toBe(false);
    type("and after that?");
    key({ key: "Enter" });
    expect(([...doc.querySelectorAll("[data-local]")].at(-1) as HTMLElement).querySelector("[data-asking]")).not.toBeNull();
    expect(mark().hidden).toBe(true);
    expect(field().placeholder).toBe("Message #dev");
    type("a plain note");
    key({ key: "Enter" });
    expect(([...doc.querySelectorAll("[data-local]")].at(-1) as HTMLElement).querySelector("[data-asking]")).toBeNull();
  });

  it("keeps a follow-up's window open when its send is refused, and lets no swap reopen it while one is being sent (#7024 part 2)", async () => {
    const source = run(
      channel("")
        .replace("data-chat-composer", 'data-chat-composer data-follow-left="600"')
        .replace('<div class="cmp-box">', '<span class="cmp-to" data-chat-to>Claude</span><div class="cmp-box">')
        .replace('<textarea class="cmp-in" name="text">', '<textarea class="cmp-in" name="text" placeholder="Reply to Claude" data-placeholder="Message #dev">'),
    );
    const mark = () => doc.querySelector("[data-chat-to]") as HTMLElement;
    reply = { status: 422, json: { problem: "No." } };
    type("and then?");
    key({ key: "Enter" });
    expect(mark().hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    // Refused: the server would still answer the next one, so the mark is back.
    expect(mark().hidden).toBe(false);
    // While a follow-up is on its way, a swap drawn before it was kept still says the window is open: it is not believed.
    let letGo: (value: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, options?: { method?: string }) => {
        if (options?.method === "POST") {
          await new Promise((resolve) => (letGo = resolve));
          return { status: 201, ok: true, redirected: false, json: async () => ({ id: 11 }) };
        }
        return { status: 200, ok: true, redirected: false, text: async () => `<!doctype html><html><head><title>New</title></head><body>${answer.html}</body></html>` };
      }),
    );
    field().value = "";
    type("and after?");
    key({ key: "Enter" });
    source.emit("open", {}, 1);
    await settle();
    answer.html = channel(`<div class="ml" id="m5">from someone</div>`).replace("data-chat-composer", 'data-chat-composer data-follow-left="500"');
    source.emit("changed", { areas: ["talk"] });
    await settle();
    expect(mark().hidden).toBe(true);
    letGo(undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(mark().hidden).toBe(true);
    expect(field().placeholder).toBe("Message #dev");
  });

  it("shuts a follow-up's window when its seconds run out (#7024 part 2)", async () => {
    run(channel("").replace("data-chat-composer", 'data-chat-composer data-follow-left="2"').replace('<div class="cmp-box">', '<span class="cmp-to" data-chat-to>Claude</span><div class="cmp-box">'));
    const mark = () => doc.querySelector("[data-chat-to]") as HTMLElement;
    expect(mark().hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(mark().hidden).toBe(true);
  });

  it("swaps in new messages while something is typed, and keeps the draft and a message still being sent", async () => {
    const source = run(channel(`<div class="ml" id="m1">old</div>`));
    source.emit("open", {}, 1);
    await settle();
    let hold: (value: unknown) => void = () => {};
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((resolve) => (hold = resolve)) as never);
    type("on its way");
    key({ key: "Enter" });
    type("half typed");
    field().focus();
    answer.html = channel(`<div class="ml" id="m1">old</div><div class="ml" id="m2">from someone else</div>`);
    source.emit("changed", { areas: ["talk"] });
    await settle();
    const log = doc.querySelector("[data-chat-log]") as HTMLElement;
    expect(log.textContent).toContain("from someone else");
    expect(log.textContent).toContain("on its way");
    expect(field().value).toBe("half typed");
    hold({ status: 201, ok: true, redirected: false, json: async () => ({ id: 3 }) });
  });

  it("offers Claude and the people on @, and issues on # from the console's copy only after a pause", async () => {
    run(channel(""));
    type("hey @cl");
    const menu = doc.querySelector(".cmp-menu") as HTMLElement;
    expect(menu.hidden).toBe(false);
    expect(menu.textContent).toContain("@Claude");
    key({ key: "Tab" });
    expect(field().value).toBe("hey @Claude ");
    type("see #69");
    await vi.advanceTimersByTimeAsync(100);
    expect(posted).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60);
    expect(posted.map((one) => one.url)).toEqual(["/find.json?q=69&kind=all"]);
    expect(menu.textContent).toContain("#6948");
    key({ key: "Enter" });
    expect(field().value).toBe("see #6948 ");
    // Enter picked from the list; it sent nothing.
    expect(posted.filter((one) => one.body)).toHaveLength(0);
  });

  it("sends a longer box on Ctrl+Enter or Cmd+Enter, where Enter breaks a line", () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
    run(page(`<form method="post" action="/issues/6/comment"><textarea name="text" data-send-keys></textarea></form>`));
    key({ key: "Enter" });
    expect(submit).not.toHaveBeenCalled();
    // Each run of the script in this file adds its listener to the one document, so only whether it was sent is counted.
    key({ key: "Enter", ctrlKey: true });
    expect(submit).toHaveBeenCalled();
    submit.mockClear();
    key({ key: "Enter", metaKey: true });
    expect(submit).toHaveBeenCalled();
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

  it("marks nothing while a typed token may answer the press with Stay, but still marks the token's own form", () => {
    run(page(`<form method="post" action="/starts"><input data-ask name="token"><button type="submit">Store</button></form><form method="post" action="/out"><button type="submit">Sign out</button></form><a href="/issues/7">x</a>`));
    (doc.querySelector("input[data-ask]") as HTMLInputElement).value = "typed";
    const [store, out] = [...doc.querySelectorAll("form")] as HTMLFormElement[];
    click(doc.querySelector("a") as Element);
    out?.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    expect(doc.querySelector(".bsy")).toBeNull();
    expect(out?.dataset.sent).toBeUndefined();
    store?.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    expect(store?.dataset.sent).toBe("1");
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

  it("leaves a copy button, a menu and the Hub's composer alone", () => {
    run(
      page(
        `<button class="ib cp" type="button" data-copy="x">Copy</button><details class="menu"><summary class="ib">More</summary></details>` +
          `<form method="post" action="/hub/dev" data-chat-composer><button class="cmp-go" type="submit">Send</button></form>`,
      ),
    );
    click(doc.querySelector("button.cp") as Element);
    click(doc.querySelector("summary") as Element);
    // The composer sends by itself, so its own handler cancels the page's send.
    const composer = doc.querySelector("form") as HTMLFormElement;
    composer.addEventListener("submit", (event) => event.preventDefault());
    composer.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    expect(doc.querySelector(".bsy")).toBeNull();
    expect(composer.dataset.sent).toBeUndefined();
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

describe("a card whose press was refused (#7187)", () => {
  it("is brought into view, since it may be far down the page", () => {
    const seen: string[] = [];
    Object.defineProperty(win.HTMLElement.prototype, "scrollIntoView", { configurable: true, value(this: HTMLElement) { seen.push(this.id); } });
    try {
      run(page('<article class="cd" id="card-1"><h2>One</h2></article><article class="cd" id="card-2"><div role="alert">Not done</div></article>'));
      expect(seen).toEqual(["card-2"]);
      seen.length = 0;
      // A card with nothing refused on it moves nothing.
      run(page('<article class="cd" id="card-1"><h2>One</h2></article>'));
      expect(seen).toEqual([]);
    } finally {
      Reflect.deleteProperty(win.HTMLElement.prototype, "scrollIntoView");
    }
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
