import { afterEach, describe, expect, it } from "vitest";
import { focusOpenerOrFallback } from "@/components/shared/dialog-opener-focus";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("focusOpenerOrFallback", () => {
  it("goes to the menu's trigger when the opener was a menu item now gone", () => {
    document.body.innerHTML = `
      <main id="main-content"><button id="more">More</button></main>
      <div role="menu" aria-labelledby="more"><div role="menuitem" id="item">Who can see</div></div>`;
    const item = document.getElementById("item")!;
    document.querySelector('[role="menu"]')!.remove();
    focusOpenerOrFallback(item);
    expect(document.activeElement).toBe(document.getElementById("more"));
  });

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
});
