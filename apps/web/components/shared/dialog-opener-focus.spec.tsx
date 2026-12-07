import { afterEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  focusOpenerOrFallback,
  openerOf,
  useOpenerTracking,
} from "@/components/shared/dialog-opener-focus";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("focusOpenerOrFallback", () => {
  it("falls back to the main landmark, never <body>", () => {
    document.body.innerHTML = `<main id="main-content"></main>`;
    focusOpenerOrFallback(document.body);
    expect(document.activeElement).toBe(
      document.getElementById("main-content"),
    );
  });

  it("skips a disabled opener", () => {
    document.body.innerHTML = `<main id="main-content"><button id="b" disabled>B</button></main>`;
    focusOpenerOrFallback(document.getElementById("b"));
    expect(document.activeElement).toBe(
      document.getElementById("main-content"),
    );
  });

  it("skips an aria-disabled opener", () => {
    document.body.innerHTML = `<main id="main-content"><button id="b" aria-disabled="true">B</button></main>`;
    focusOpenerOrFallback(document.getElementById("b"));
    expect(document.activeElement).toBe(
      document.getElementById("main-content"),
    );
  });

  it("goes back into a dialog still open under the closed one", () => {
    document.body.innerHTML = `<main id="main-content"></main><div role="dialog" data-state="open" tabindex="-1" id="d"></div>`;
    focusOpenerOrFallback(null);
    expect(document.activeElement).toBe(document.getElementById("d"));
  });

  it("skips an opener that left the page", () => {
    document.body.innerHTML = `<main id="main-content"><button id="b">B</button></main>`;
    const gone = document.getElementById("b")!;
    gone.remove();
    focusOpenerOrFallback(gone);
    expect(document.activeElement).toBe(
      document.getElementById("main-content"),
    );
  });
});

describe("openerOf", () => {
  it("names a pressed button that never took focus (Safari)", () => {
    const { unmount } = renderHook(() => useOpenerTracking(true));
    document.body.innerHTML = `<button id="new">New folder</button>`;
    const button = document.getElementById("new")!;
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(document.activeElement).toBe(document.body);
    expect(openerOf()).toBe(button);
    unmount();
  });

  it("names a menu's button for a press on one of its items", () => {
    const { unmount } = renderHook(() => useOpenerTracking(true));
    document.body.innerHTML = `
      <button id="more">More</button>
      <div role="menu" aria-labelledby="more"><div role="menuitem" id="item">Who can see</div></div>`;
    document
      .getElementById("item")!
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    document.querySelector('[role="menu"]')!.remove();
    expect(openerOf()).toBe(document.getElementById("more"));
    unmount();
  });
});
