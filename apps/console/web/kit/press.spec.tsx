import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { postForm } from "../api.js";
import { Button } from "./button.js";
import { CHECK_AFTER_MS, confirmed, GIVE_UP_MS, MOST_TOASTS, NOT_RECEIVED, PressProvider, SENT_FADE_MS, trimmed, UNCONFIRMED, usePress, type Outcome, type Send } from "./press.js";
import type { Toast } from "./toasts.js";

/** A press whose answer a spec gives when it likes. */
function held() {
  let give: (outcome: Outcome) => void = () => {};
  const sent = vi.fn<Send>(() => new Promise<Outcome>((resolve) => (give = resolve)));
  return { sent, give: (outcome: Outcome) => act(() => give(outcome)) };
}

/** Two buttons, each its own press, as a page would draw them. */
function Two({ a, b }: { a: Send; b: Send }) {
  const press = usePress();
  return (
    <>
      <Button label="Build A" pending={press.pending("a")} onPress={() => void press.run("a", "Build #1", a)}>
        Build
      </Button>
      <Button label="Build B" pending={press.pending("b")} onPress={() => void press.run("b", "Build #2", b)}>
        Build
      </Button>
    </>
  );
}

const tray = () => screen.getByRole("log", { name: "Presses" });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The console's answer to a press's value look-up (`GET /once.json`), as a spec sets it; every look is counted. */
function lookUps(state: () => string | "throw") {
  const looked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      looked.push(new URL(url, "https://console.test").searchParams.get("value") ?? "");
      const now = state();
      if (now === "throw") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify({ state: now }), { status: 200 });
    }),
  );
  return looked;
}

/** A press whose post never answers, and which notices when the layer ends it. */
function hung() {
  const seen = { aborted: false, once: "" };
  const sent = vi.fn<Send>(
    (signal) =>
      new Promise<Outcome>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          seen.aborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
  );
  return { sent, seen };
}

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("the press layer (#7647)", () => {
  it("runs two presses at once: each button alone waits, each says Sent at once, and the server's words land on its toast", async () => {
    const a = held();
    const b = held();
    render(
      <PressProvider>
        <Two a={a.sent} b={b.sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    fireEvent.click(screen.getByRole("button", { name: "Build B" }));
    expect(a.sent).toHaveBeenCalledTimes(1);
    expect(b.sent).toHaveBeenCalledTimes(1);
    for (const name of ["Build A", "Build B"]) {
      const button = screen.getByRole("button", { name });
      expect(button.getAttribute("aria-busy")).toBe("true");
      expect((button as HTMLButtonElement).disabled).toBe(false);
    }
    // Optimistic (#7787): each says Sent the moment it is pressed.
    expect(within(tray()).getByText("Sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText("Sent: Build #2")).toBeTruthy();
    await b.give({ ok: true, words: "#2 added · 1st up next" });
    expect(within(tray()).getByText("Sent: Build #2")).toBeTruthy();
    expect(within(tray()).getByText("#2 added · 1st up next")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Build B" }).getAttribute("aria-busy")).toBeNull();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBe("true");
    await a.give({ ok: true });
    expect(within(tray()).getByText("Sent: Build #1")).toBeTruthy();
  });

  it("ignores a second press on the same button while its first is on its way", () => {
    const a = held();
    render(
      <PressProvider>
        <Two a={a.sent} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    expect(a.sent).toHaveBeenCalledTimes(1);
    expect(within(tray()).getAllByText("Sent: Build #1")).toHaveLength(1);
  });

  it("says a refusal with Retry, which sends again, and Dismiss, which clears it", async () => {
    let answers: Outcome[] = [{ ok: false, words: "Only the owner builds." }, { ok: true }];
    const sent = vi.fn<Send>(async () => {
      const [next, ...rest] = answers;
      answers = rest;
      return next as Outcome;
    });
    render(
      <PressProvider>
        <Two a={sent} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    expect(await within(tray()).findByText("Not sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText("Only the owner builds.")).toBeTruthy();
    fireEvent.click(within(tray()).getByRole("button", { name: "Retry: Build #1" }));
    expect(await within(tray()).findByText("Sent: Build #1")).toBeTruthy();
    expect(sent).toHaveBeenCalledTimes(2);
    expect(within(tray()).queryByText("Not sent: Build #1")).toBeNull();

    answers = [{ ok: false, words: "Refused." }];
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await within(tray()).findByText("Not sent: Build #1");
    fireEvent.click(within(tray()).getByRole("button", { name: "Dismiss: Build #1" }));
    expect(within(tray()).queryByText("Not sent: Build #1")).toBeNull();
  });

  it("never calls a slow press not sent: one answering after 25 seconds ends as Sent, and its post is not given up on", async () => {
    vi.useFakeTimers();
    lookUps(() => "pending");
    let give: (outcome: Outcome) => void = () => {};
    let aborted = false;
    const slow = vi.fn<Send>(
      (signal) =>
        new Promise<Outcome>((resolve) => {
          give = resolve;
          signal.addEventListener("abort", () => void (aborted = true));
        }),
    );
    render(
      <PressProvider>
        <Two a={slow} b={async () => ({ ok: true })} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(CHECK_AFTER_MS + 5_000);
    expect(aborted).toBe(false);
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBe("true");
    await act(async () => give({ ok: true, words: "#1 added · 1st up next" }));
    expect(within(tray()).getByText("Sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText("#1 added · 1st up next")).toBeTruthy();
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBeNull();
  });

  it("ends a press whose answer never comes quietly once its value reads done, and its page reads it as done", async () => {
    vi.useFakeTimers();
    let state = "pending";
    const looked = lookUps(() => state);
    let read: Outcome | null = null;
    const once = { value: "" };
    const lost: Send = async (signal) => {
      try {
        return await new Promise<Outcome>((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
      } catch {
        read = await confirmed(signal);
        return read;
      }
    };
    render(
      <PressProvider>
        <Two a={lost} b={async () => ({ ok: true })} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(SENT_FADE_MS + 1);
    // The Sent toast has faded: nothing more is said while it is checked.
    expect(within(tray()).queryByText(/Build #1/)).toBeNull();
    await advance(CHECK_AFTER_MS);
    expect(looked.length).toBeGreaterThan(0);
    once.value = looked[0] ?? "";
    expect(once.value).toMatch(/^[A-Za-z0-9_-]{16,}$/);
    state = "done";
    await advance(10_000);
    expect(read).toEqual({ ok: true, words: null });
    expect(within(tray()).queryByText(/Build #1/)).toBeNull();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBeNull();
  });

  it("says Not sent, with Retry on the same value, only once the value shows the press never reached the console", async () => {
    vi.useFakeTimers();
    const looked = lookUps(() => "none");
    const a = hung();
    render(
      <PressProvider>
        <Two a={a.sent} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(CHECK_AFTER_MS + 30_000);
    // Not yet received is not a failure while it may still arrive.
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
    await advance(GIVE_UP_MS);
    expect(a.seen.aborted).toBe(true);
    expect(within(tray()).getByText("Not sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText(NOT_RECEIVED)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBeNull();
    const first = looked[0];
    fireEvent.click(within(tray()).getByRole("button", { name: "Retry: Build #1" }));
    await advance(CHECK_AFTER_MS + 1);
    // The Retry looks up (and posts) the very value its press first carried.
    expect(looked[looked.length - 1]).toBe(first);
  });

  it("says a press the console could not settle as a neutral Sent line with no Retry, since it may have been done", async () => {
    vi.useFakeTimers();
    lookUps(() => "unknown");
    const a = hung();
    render(
      <PressProvider>
        <Two a={a.sent} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(CHECK_AFTER_MS + 1);
    expect(within(tray()).getByText("Sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText(UNCONFIRMED)).toBeTruthy();
    expect(within(tray()).queryByRole("button", { name: "Retry: Build #1" })).toBeNull();
    expect(within(tray()).getByRole("button", { name: "Dismiss: Build #1" })).toBeTruthy();
  });

  it("settles a post that throws (a dropped connection) by its value at once, not as a failure", async () => {
    vi.useFakeTimers();
    let state = "throw";
    const looked = lookUps(() => state);
    const dropped = vi.fn<Send>(() => Promise.reject(new TypeError("Failed to fetch")));
    render(
      <PressProvider>
        <Two a={dropped} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(10_000);
    // Looked up at once, well before the 20 seconds a slow answer waits.
    expect(looked.length).toBeGreaterThan(0);
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
    state = "done";
    await advance(10_000);
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBeNull();
  });

  it("says a post that threw and never reached the console Not sent, once its value has read none past the give-up", async () => {
    vi.useFakeTimers();
    lookUps(() => "none");
    const dropped = vi.fn<Send>(() => Promise.reject(new TypeError("Failed to fetch")));
    render(
      <PressProvider>
        <Two a={dropped} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(GIVE_UP_MS - 10_000);
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
    await advance(30_000);
    expect(within(tray()).getByText("Not sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText(NOT_RECEIVED)).toBeTruthy();
  });

  it("keeps a press going when the page it was pressed on goes, and its toast still says how it ended", async () => {
    const a = held();
    function Page() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setShown(false)}>
            Leave
          </button>
          {shown ? <Two a={a.sent} b={held().sent} /> : null}
        </>
      );
    }
    render(
      <PressProvider>
        <Page />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(screen.queryByRole("button", { name: "Build A" })).toBeNull();
    await a.give({ ok: false, words: "Refused." });
    expect(within(tray()).getByText("Not sent: Build #1")).toBeTruthy();
  });

  it("hands a page whose post threw its own words for the verdict, not the bare verdict", async () => {
    vi.useFakeTimers();
    lookUps(() => "done");
    let got: Outcome | null = null;
    function Quiet() {
      const press = usePress();
      const send: Send = async (signal) => {
        try {
          throw new TypeError("Failed to fetch");
        } catch {
          const settled = await confirmed(signal);
          return settled.ok ? { ok: true, words: "Message sent" } : settled;
        }
      };
      return (
        <button type="button" onClick={() => void press.run("message", "Message to A", send, { quiet: true }).then((one) => (got = one))}>
          Send
        </button>
      );
    }
    render(
      <PressProvider>
        <Quiet />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await advance(1_000);
    expect(got).toEqual({ ok: true, words: "Message sent" });
    // Settled by its value, a quiet press is said in the tray too: its form had no answer to say in place.
    expect(within(tray()).getByText("Sent: Message to A")).toBeTruthy();
    expect(within(tray()).getByText("Message sent")).toBeTruthy();
  });

  it("keeps a press's unconfirmed warning even when its page calls it done in its own words", async () => {
    vi.useFakeTimers();
    lookUps(() => "unknown");
    const send: Send = async (signal) => {
      try {
        return await new Promise<Outcome>((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
      } catch {
        const settled = await confirmed(signal);
        return settled.ok ? { ok: true, words: "Saved." } : settled;
      }
    };
    render(
      <PressProvider>
        <Two a={send} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(CHECK_AFTER_MS + 2_000);
    expect(within(tray()).getByText(UNCONFIRMED)).toBeTruthy();
    await advance(SENT_FADE_MS * 3);
    expect(within(tray()).getByText(UNCONFIRMED)).toBeTruthy();
  });

  it("never leaves a press in flight for good: looks that never answer end it as not confirmed", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))))),
    );
    const a = hung();
    render(
      <PressProvider>
        <Two a={a.sent} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await advance(GIVE_UP_MS + 90_000);
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBeNull();
    expect(within(tray()).getByText(UNCONFIRMED)).toBeTruthy();
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
  });

  it("shows at most five toasts, dropping the oldest Sent ones first, then unconfirmed, then refusals", () => {
    const toast = (id: number, state: Toast["state"]): Toast => ({ id, key: `k${id}`, label: `#${id}`, state, words: null, retry: true });
    const many = [toast(1, "failed"), toast(2, "sent"), toast(3, "unconfirmed"), toast(4, "sent"), toast(5, "failed"), toast(6, "unconfirmed"), toast(7, "failed")];
    expect(trimmed(many).map((one) => one.id)).toEqual([1, 3, 5, 6, 7]);
    expect(trimmed([...many, toast(8, "failed")]).map((one) => one.id)).toEqual([1, 5, 6, 7, 8]);
    expect(trimmed(many)).toHaveLength(MOST_TOASTS);
    // A full tray of refusals never drops the press just made: the oldest refusal goes instead.
    const full = [toast(1, "failed"), toast(2, "failed"), toast(3, "failed"), toast(4, "failed"), toast(5, "failed"), toast(6, "sent")];
    expect(trimmed(full).map((one) => one.id)).toEqual([2, 3, 4, 5, 6]);
  });

  it("sends a Retry with the same one-time value as the press it retries, so the server does it once; a new press gets a new one", async () => {
    const onces: string[] = [];
    let status = 503;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: unknown, init?: RequestInit) => {
        onces.push(new URLSearchParams(String(init?.body)).get("once") ?? "");
        return new Response(JSON.stringify(status === 200 ? { notice: "Started" } : { problem: "Not yet." }), { status });
      }),
    );
    const send: Send = async (signal) => {
      const response = await postForm("/settings/accounts/test", {}, signal);
      return response.ok ? { ok: true } : { ok: false, words: "Not yet." };
    };
    render(
      <PressProvider>
        <Two a={send} b={held().sent} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await within(tray()).findByText("Not sent: Build #1");
    status = 200;
    fireEvent.click(within(tray()).getByRole("button", { name: "Retry: Build #1" }));
    await within(tray()).findByText("Sent: Build #1");
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    await waitFor(() => expect(onces).toHaveLength(3));
    expect(onces[0]).toMatch(/^[A-Za-z0-9_-]{16,}$/);
    expect(onces[1]).toBe(onces[0]);
    expect(onces[2]).not.toBe(onces[0]);
  });

  it("says a quiet press in a toast after all when its page has gone before it ended", async () => {
    const a = held();
    function Quiet() {
      const press = usePress();
      return (
        <button type="button" onClick={() => void press.run("save", "Save settings", a.sent, { quiet: true })}>
          Save
        </button>
      );
    }
    function Page() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setShown(false)}>
            Leave
          </button>
          {shown ? <Quiet /> : null}
        </>
      );
    }
    render(
      <PressProvider>
        <Page />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(within(tray()).queryByText(/Save settings/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    await a.give({ ok: false, words: "The address is not valid." });
    expect(within(tray()).getByText("Not sent: Save settings")).toBeTruthy();
    expect(within(tray()).getByRole("button", { name: "Retry: Save settings" })).toBeTruthy();
  });
});
