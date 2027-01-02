import { describe, expect, it, vi } from "vitest";
import { addressWith, heldPage, keepOwnPagesOnBack } from "./address";

function here(): string {
  return `${window.location.pathname}${window.location.search}`;
}

describe("addressWith", () => {
  it("merges a parameter and keeps the rest", () => {
    expect(addressWith("/events?day=2026-11-30", { event: "e1" })).toBe(
      "/events?day=2026-11-30&event=e1",
    );
  });
  it("removes a parameter set to null or empty", () => {
    expect(addressWith("/events?day=d&event=e1", { event: null })).toBe(
      "/events?day=d",
    );
    expect(addressWith("/events?event=e1", { event: "" })).toBe("/events");
  });
});

describe("keepOwnPagesOnBack", () => {
  const entry = (page: string, address: string, marks = {}) =>
    window.history.pushState(
      { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: page, ...marks },
      "",
      address,
    );
  const back = async () => {
    const heard: unknown[] = [];
    // Next's own listener: it asks the server for a page it doesn't hold.
    const next = (event: PopStateEvent) =>
      heard.push(event.state.__PRIVATE_NEXTJS_INTERNALS_TREE);
    window.addEventListener("popstate", next);
    window.history.back();
    await vi.waitFor(() => expect(heard.length).toBeGreaterThan(0));
    window.removeEventListener("popstate", next);
    return heard;
  };

  it("gives an entry from before a reload the page Next holds now, and tells Next once", async () => {
    entry("before the reload", "/chat", { kept: 1 });
    entry("held now", "/events");
    const held = heldPage();
    const stop = keepOwnPagesOnBack(
      () => true,
      () => held,
    );
    expect(await back()).toEqual(["held now"]);
    stop();
    expect(here()).toBe("/chat");
    expect(window.history.state).toMatchObject({ kept: 1 });
    expect(heldPage()).toBe("held now");
  });

  it("leaves an address the shell doesn't draw to Next", async () => {
    entry("a dead address", "/nowhere");
    entry("held now", "/events");
    const stop = keepOwnPagesOnBack(
      (pathname) => pathname !== "/nowhere",
      () => "held now",
    );
    expect(await back()).toEqual(["a dead address"]);
    stop();
  });
});
