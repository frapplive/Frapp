import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterAll, expect, it, vi } from "vitest";

/** On `process`, the one thing the runner leaves alone. */
const shared = process as typeof process & {
  heard: () => void;
  slow?: "loading" | "loaded";
};
const { env } = process;
const globals = globalThis as unknown as Record<string, unknown>;

function Counter({ name }: { name: string }) {
  const [clicks, setClicks] = useState(0);
  return (
    <button onClick={() => setClicks(clicks + 1)}>
      {name} {clicks}
    </button>
  );
}

/**
 * Checks that nothing reached this file, then leaves behind all it can. Every
 * file does both, so whichever runs later in a process is the one that proves it.
 */
export function suite(name: string) {
  it(`starts clean in process ${process.pid}`, async () => {
    expect(shared.slow).not.toBe("loading");
    const heard = vi.fn();
    shared.heard = heard;
    expect((await import("./counter")).call()).toBe(1);
    // No factory, so it makes its own mock and doesn't take another file's.
    vi.doMock("./send");
    expect((await import("./send")).send()).toBe(undefined);
    expect(process.listenerCount("unhandledRejection")).toBe(1);

    expect(env.LEFT_BEHIND).toBe(undefined);
    expect(globals.leftBehind).toBe(undefined);
    expect(structuredClone({ a: 1 })).toEqual({ a: 1 });
    expect([]).not.toHaveProperty("leftBehind");
    expect(Math.random()).not.toBe(2);
    expect(vi.isFakeTimers()).toBe(false);
    // Another file's stubs would be undone over what this one set.
    env.STUBBED = globals.stubbed = name;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    expect(env.STUBBED).toBe(name);
    expect(globals.stubbed).toBe(name);

    expect(document.documentElement.outerHTML).toBe(
      "<html><head></head><body></body></html>",
    );
    expect(document.cookie).toBe("");
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(location.pathname).toBe("/");
    expect(Element.prototype.scrollIntoView).toBe(undefined);
    expect(new Request("https://a.test") instanceof Request).toBe(true);
    window.dispatchEvent(new Event("left-behind"));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(heard).not.toHaveBeenCalled();
    // jsdom schedules a frame with whatever `setTimeout` is at the time, so one
    // asked for under fake timers used to stop them all.
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });

  it("draws a component and uses it", async () => {
    render(<Counter name={name} />);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByText(`${name} 1`));
  });

  it("had the last test's component taken away", () => {
    expect(document.body.childNodes).toHaveLength(0);
  });

  it("leaves everything behind", async () => {
    vi.resetModules();
    (await import("./counter")).call();
    vi.doMock("./send", () => ({ send: () => "mocked" }));
    await import("./send");

    const heard = () => shared.heard();
    process.on("unhandledRejection", heard);
    window.addEventListener("left-behind", heard);
    setInterval(heard, 10);
    globals.leftBehind = true;
    globals.structuredClone = () => "stubbed";
    Object.assign(Array.prototype, { leftBehind: true });
    Math.random = () => 2;
    env.LEFT_BEHIND = name;
    vi.stubGlobal("stubbed", "stub");
    vi.stubEnv("STUBBED", "stub");
    Element.prototype.scrollIntoView = () => {};
    document.title = name;
    document.documentElement.className = name;
    document.cookie = "left=behind";
    localStorage.setItem("left", "behind");
    history.pushState(null, "", "/left/behind");
    vi.useFakeTimers();
    render(<Counter name={name} />);
    window.requestAnimationFrame(heard);
  });

  afterAll(() => {
    document.body.append("left behind");
    shared.slow = "loading";
    void import("./slow");
  });
}
