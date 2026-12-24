import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdRecorder, type TabHold } from "./tab-hold";

/**
 * One tab at a time has the recorder (#8011). Each `Tab` here is a tab of the
 * same browser: they share its locks and its channel, and the browser grants
 * the lock to whoever is next when one lets go.
 */
class Locks {
  private held = false;
  private line: { run: () => void; signal: AbortSignal }[] = [];
  request = (
    _name: string,
    { signal }: { signal: AbortSignal },
    hold: () => Promise<void> | undefined,
  ) =>
    new Promise<void>((resolve, reject) => {
      const run = () => {
        this.held = true;
        void Promise.resolve(hold()).then(() => {
          this.held = false;
          resolve();
          this.next();
        });
      };
      this.line.push({ run, signal });
      signal.addEventListener("abort", () => {
        this.line = this.line.filter((one) => one.run !== run);
        reject(new DOMException("Stopped", "AbortError"));
      });
      this.next();
    });
  private next() {
    queueMicrotask(() => {
      if (!this.held) this.line.shift()?.run();
    });
  }
}

let channels: Channel[] = [];
class Channel {
  private listeners = new Set<() => void>();
  constructor() {
    channels.push(this);
  }
  addEventListener(_type: string, listener: () => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: string, listener: () => void) {
    this.listeners.delete(listener);
  }
  postMessage() {
    for (const other of channels) {
      if (other !== this) for (const told of other.listeners) told();
    }
  }
  close() {
    channels = channels.filter((one) => one !== this);
  }
}

const settle = () => vi.advanceTimersByTimeAsync(5);
const tabs: TabHold[] = [];
const open = (busy = () => false) => {
  const heard = vi.spyOn(window, "addEventListener");
  const tab = {
    has: false,
    hold: holdRecorder({ busy, onChange: (held) => (tab.has = held) }),
    /** The member comes to this tab: they share one window here. */
    comeTo: () => undefined as void,
  };
  const focus = heard.mock.calls.find(([type]) => type === "focus")![1];
  tab.comeTo = () => (focus as () => void)();
  heard.mockRestore();
  tabs.push(tab.hold);
  return tab;
};

beforeEach(() => {
  vi.useFakeTimers();
  channels = [];
  vi.stubGlobal("BroadcastChannel", Channel);
  vi.stubGlobal("navigator", { locks: new Locks() });
});
afterEach(() => {
  for (const tab of tabs.splice(0)) tab.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("which tab has the recorder", () => {
  it("is the one opened last, while the other isn't using it", async () => {
    const first = open();
    await settle();
    expect(first.has).toBe(true);
    const second = open();
    await settle();
    expect([first.has, second.has]).toEqual([false, true]);
  });

  it("stays with a tab that is recording, and goes over once that is done", async () => {
    let recording = true;
    const first = open(() => recording);
    await settle();
    const second = open();
    await settle();
    expect([first.has, second.has]).toEqual([true, false]);
    // Told of nothing owed while it still records.
    first.hold.freed();
    await settle();
    expect(first.has).toBe(true);
    recording = false;
    first.hold.freed();
    await settle();
    expect([first.has, second.has]).toEqual([false, true]);
  });

  it("stays put when it is done and nobody asked", async () => {
    const only = open();
    await settle();
    only.hold.freed();
    await settle();
    expect(only.has).toBe(true);
  });

  it("stays with the tab they came back to before it was done", async () => {
    let recording = true;
    const first = open(() => recording);
    await settle();
    const second = open();
    await settle();
    // Back in the tab that records, to end the meeting there.
    first.comeTo();
    await settle();
    recording = false;
    first.hold.freed();
    await settle();
    expect([first.has, second.has]).toEqual([true, false]);
  });

  it("goes to the next tab when the one that has it closes", async () => {
    const first = open(() => true);
    await settle();
    const second = open();
    await settle();
    first.hold.stop();
    await settle();
    expect(second.has).toBe(true);
  });
});
