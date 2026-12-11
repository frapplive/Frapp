import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { postForm } from "../api.js";
import { Button } from "./button.js";
import { MOST_TOASTS, PRESS_TIMEOUT_MS, PressProvider, SENT_FADE_MS, TIMED_OUT, trimmed, usePress, type Outcome, type Send } from "./press.js";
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
});

describe("the press layer (#7647)", () => {
  it("runs two presses at once: each button alone waits, both are sent, and each toast says how it ended", async () => {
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
    expect(within(tray()).getByText("Sending: Build #1")).toBeTruthy();
    expect(within(tray()).getByText("Sending: Build #2")).toBeTruthy();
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
    expect(within(tray()).getAllByText("Sending: Build #1")).toHaveLength(1);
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

  it("gives up on a press that has not answered in 20 seconds, aborting it, and lets a Sent toast fade", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const hung = vi.fn<Send>(
      (signal) =>
        new Promise<Outcome>(() => {
          signal.addEventListener("abort", () => void (aborted = true));
        }),
    );
    render(
      <PressProvider>
        <Two a={hung} b={async () => ({ ok: true })} />
      </PressProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build A" }));
    fireEvent.click(screen.getByRole("button", { name: "Build B" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SENT_FADE_MS + 1);
    });
    // The Sent toast has faded; the hung one still says Sending.
    expect(within(tray()).queryByText("Sent: Build #2")).toBeNull();
    expect(within(tray()).getByText("Sending: Build #1")).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PRESS_TIMEOUT_MS);
    });
    expect(aborted).toBe(true);
    expect(within(tray()).getByText("Not sent: Build #1")).toBeTruthy();
    expect(within(tray()).getByText(TIMED_OUT)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Build A" }).getAttribute("aria-busy")).toBeNull();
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

  it("shows at most five toasts, dropping the oldest Sent ones first and never one still sending", () => {
    const toast = (id: number, state: Toast["state"]): Toast => ({ id, key: `k${id}`, label: `#${id}`, state, words: null, retry: true });
    const many = [toast(1, "failed"), toast(2, "sent"), toast(3, "sending"), toast(4, "sent"), toast(5, "failed"), toast(6, "sending"), toast(7, "sending")];
    const kept = trimmed(many);
    expect(kept).toHaveLength(MOST_TOASTS);
    expect(kept.map((one) => one.id)).toEqual([1, 3, 5, 6, 7]);
    expect(trimmed([toast(1, "sending"), toast(2, "sending"), toast(3, "sending"), toast(4, "sending"), toast(5, "sending"), toast(6, "sending")])).toHaveLength(6);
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
