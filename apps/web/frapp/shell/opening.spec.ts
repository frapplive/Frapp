import { beforeEach, describe, expect, it, vi } from "vitest";
import { isOpeningPage, noteMoved, noteOpening } from "./opening";

describe("whether a press is opening another page (#8669)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/members?member=u1");
    window.dispatchEvent(new Event("pointerdown"));
  });

  it("is so from the navigation's start until the address moves", () => {
    expect(isOpeningPage()).toBe(false);
    noteOpening("/events");
    expect(isOpeningPage()).toBe(true);
    window.history.pushState(null, "", "/events");
    expect(isOpeningPage()).toBe(false);
  });

  it("is over with the next press, though the page never opened", () => {
    noteOpening("/events");
    window.dispatchEvent(new Event("pointerdown"));
    expect(isOpeningPage()).toBe(false);
  });

  it("is so for the rest of a press that moved the shell itself", () => {
    vi.useFakeTimers();
    noteMoved();
    expect(isOpeningPage()).toBe(true);
    vi.runAllTimers();
    expect(isOpeningPage()).toBe(false);
    vi.useRealTimers();
  });

  it("is not so for the address already open", () => {
    noteOpening("/members?member=u1");
    expect(isOpeningPage()).toBe(false);
  });
});
