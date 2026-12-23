import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { greeting } from "./greeting";

/** On `process`, the one thing the runner leaves alone. */
const shared = (process.sharedWorkerTest ??= {});

function Button({ children }) {
  const [clicks, setClicks] = useState(0);
  const onClick = () => setClicks(clicks + 1);
  return createElement("button", { onClick }, `${children} ${clicks}`);
}

/**
 * Checks that nothing reached this file, then leaves behind all it can. Every
 * file does both, so whichever runs later in a process is the one that proves it.
 */
export function suite(name) {
  it(`starts clean in process ${process.pid}`, async () => {
    shared.heard = 0;
    expect((await import("./counter")).call()).toBe(1);
    expect(greeting).toBe("hello");
    expect((await import("./greeting")).greeting).toBe("hello");

    expect(process.env.LEFT_BEHIND).toBe(undefined);
    expect(globalThis.leftBehind).toBe(undefined);
    expect(structuredClone({ a: 1 })).toEqual({ a: 1 });
    expect(vi.isFakeTimers()).toBe(false);
    // Another file's stubs would be undone over what this one set.
    process.env.STUBBED = globalThis.stubbed = name;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    expect(process.env.STUBBED).toBe(name);
    expect(globalThis.stubbed).toBe(name);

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
    expect(shared.heard).toBe(0);
    // jsdom schedules a frame with whatever `setTimeout` is at the time, so one
    // asked for under fake timers used to stop them all.
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });

  it("draws a component and uses it", async () => {
    render(createElement(Button, null, name));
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
    vi.doMock("./greeting", () => ({ greeting: "mocked" }));

    const heard = () => void shared.heard++;
    window.addEventListener("left-behind", heard);
    setInterval(heard, 10);
    globalThis.leftBehind = true;
    globalThis.structuredClone = () => "stubbed";
    process.env.LEFT_BEHIND = name;
    vi.stubGlobal("stubbed", "stub");
    vi.stubEnv("STUBBED", "stub");
    Element.prototype.scrollIntoView = () => {};
    document.title = name;
    document.documentElement.className = name;
    document.cookie = "left=behind";
    localStorage.setItem("left", "behind");
    history.pushState(null, "", "/left/behind");
    vi.useFakeTimers();
    render(createElement(Button, null, name));
    window.requestAnimationFrame(heard);
    expect(cleanup).toBeTypeOf("function");
  });

  afterAll(() => {
    document.body.append("left behind");
  });
}
