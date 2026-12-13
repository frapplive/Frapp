import { describe, expect, it, vi } from "vitest";

import { contentShown, openBegins, resetOpens, send } from "./opens.js";
import { OPENS_PATH } from "./routes.js";

/** A frame that comes at once, so a spec reads what was measured without waiting for paint. */
const now = (done: () => void) => done();

function beacon() {
  const sent: { url: string; body: URLSearchParams }[] = [];
  vi.stubGlobal("navigator", { sendBeacon: (url: string, body: URLSearchParams) => (sent.push({ url, body }), true) });
  const meta = document.createElement("meta");
  meta.name = "console-csrf";
  meta.content = "the-token";
  document.head.append(meta);
  return { sent, done: () => meta.remove() };
}

describe("an open's time (#7665)", () => {
  it("times the full load from the start of the page's load, then each click from the click, repeat when its read was kept", () => {
    const { sent, done } = beacon();
    vi.spyOn(performance, "now").mockReturnValue(900);
    expect(openBegins("work", ["work"], false)).toBe("load");
    contentShown(["work"], now);
    vi.spyOn(performance, "now").mockReturnValue(1_000);
    expect(openBegins("roadmap", ["roadmap"], false)).toBe("first");
    vi.spyOn(performance, "now").mockReturnValue(1_240);
    contentShown(["roadmap"], now);
    vi.spyOn(performance, "now").mockReturnValue(2_000);
    expect(openBegins("work", ["work"], true)).toBe("repeat");
    vi.spyOn(performance, "now").mockReturnValue(2_016);
    contentShown(["work"], now);
    send();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(OPENS_PATH);
    expect(sent[0]?.body.get("csrf")).toBe("the-token");
    expect((JSON.parse(sent[0]?.body.get("opens") ?? "[]") as { route: string; kind: string; ms: number }[]).map(({ route, kind, ms }) => [route, kind, ms])).toEqual([
      ["work", "load", 900],
      ["roadmap", "first", 240],
      ["work", "repeat", 16],
    ]);
    done();
  });

  it("measures an open once, and not at all when another began before its content came", () => {
    const { sent, done } = beacon();
    openBegins("work", ["work"], false);
    openBegins("roadmap", ["roadmap"], false);
    // Work's read landing late is not Roadmap's open.
    contentShown(["work"], now);
    contentShown(["roadmap"], now);
    contentShown(["roadmap"], now);
    send();
    expect((JSON.parse(sent[0]?.body.get("opens") ?? "[]") as { route: string }[]).map((one) => one.route)).toEqual(["roadmap"]);
    done();
  });

  it("drops a measurement whose frame comes after a reset, so one spec's open never lands in the next (#7805)", () => {
    const { sent, done } = beacon();
    let held = () => {};
    openBegins("health-uptime", ["health", "uptime"], false);
    contentShown(["health", "uptime"], (frame) => (held = frame));
    resetOpens();
    held();
    send();
    expect(sent).toHaveLength(0);
    // The reset left a fresh tab behind: its first open is the full load.
    expect(openBegins("find", ["find"], false)).toBe("load");
    done();
  });

  it("holds nothing in a browser that cannot send it", () => {
    vi.stubGlobal("navigator", {});
    openBegins("work", ["work"], false);
    contentShown(["work"], now);
    expect(() => send()).not.toThrow();
  });
});
