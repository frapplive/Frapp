import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({
  value: { isSuccess: false, isError: false, data: undefined } as {
    isSuccess: boolean;
    isError: boolean;
    data?: { allowed: boolean; on: boolean };
  },
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/x/messages" }));
vi.mock("@repo/hooks", () => ({ useNewFrappPreview: () => read.value }));

import { PreviewGate } from "./preview-gate";
import { CURRENT_APP_PARAM, NEW_FRAPP_COOKIE } from "./preview.js";

/**
 * The web gate (#6443): the cookie only steers routing, so nothing of the new
 * app draws until the account's own switch says on, and a browser whose
 * account doesn't back the cookie is sent to the same address in today's app.
 */
describe("PreviewGate", () => {
  const replace = vi.fn();

  beforeEach(() => {
    document.cookie = `${NEW_FRAPP_COOKIE}=1; path=/`;
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: "?channel=c-1",
      replace,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    replace.mockClear();
    window.sessionStorage.clear();
    document.cookie = `${NEW_FRAPP_COOKIE}=; path=/; max-age=0`;
  });

  const draw = () =>
    render(
      <PreviewGate>
        <p>new app</p>
      </PreviewGate>,
    );

  it("draws nothing while the switch is being read", () => {
    read.value = { isSuccess: false, isError: false };
    draw();
    expect(screen.queryByText("new app")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("draws the new app for an account whose switch is on", () => {
    read.value = { isSuccess: true, isError: false, data: { allowed: true, on: true } };
    draw();
    expect(screen.getByText("new app")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ["an account not on the allowlist", { isSuccess: true, isError: false, data: { allowed: false, on: false } }],
    ["a switch turned off elsewhere", { isSuccess: true, isError: false, data: { allowed: true, on: false } }],
    ["a first read that failed", { isSuccess: false, isError: true }],
    [
      "a re-read that failed after the account answered off",
      { isSuccess: false, isError: true, data: { allowed: true, on: false } },
    ],
  ])("sends %s to today's app at the same address, cookie cleared", (_, state) => {
    read.value = state;
    draw();
    expect(screen.queryByText("new app")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/messages?channel=c-1");
    expect(document.cookie).not.toContain(`${NEW_FRAPP_COOKIE}=1`);
  });

  // A failed write reads the switch again; with the API unreachable that
  // read fails too, and the query is in error with its last answer kept.
  it("keeps a tester in the new app when a re-read fails and the last answer said on", () => {
    read.value = { isSuccess: false, isError: true, data: { allowed: true, on: true } };
    draw();
    expect(screen.getByText("new app")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(document.cookie).toContain(`${NEW_FRAPP_COOKIE}=1`);
  });

  // A cookie the gate can't clear still steers the reload back to the new
  // app, where it is refused again: without a guard the tab reloads for ever.
  describe("a cookie it can't clear", () => {
    const OFF = { isSuccess: true, isError: false, data: { allowed: false, on: false } };
    const PLAIN = "/messages?channel=c-1";
    const MARKED = `/messages?channel=c-1&${CURRENT_APP_PARAM}=0`;
    /** Each draw is the page the last `replace` loaded: a fresh gate, the same tab. */
    const load = () => draw().unmount();

    it("set with another path or domain: it never reloads, and leaves by the address no rewrite takes", () => {
      vi.spyOn(document, "cookie", "get").mockReturnValue(`${NEW_FRAPP_COOKIE}=1`);
      read.value = OFF;
      load();
      load();
      expect(replace.mock.calls).toEqual([[MARKED], [MARKED]]);
    });

    it("hidden from scripts: it reloads once, then leaves by the address no rewrite takes", () => {
      read.value = OFF;
      load();
      load();
      load();
      expect(replace.mock.calls).toEqual([[PLAIN], [MARKED], [MARKED]]);
    });

    it("with storage blocked, it can't count a reload, so it doesn't make one", () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
      read.value = OFF;
      load();
      expect(replace.mock.calls).toEqual([[MARKED]]);
    });

    it("reloads again for a new refusal after the new app has drawn", () => {
      read.value = OFF;
      load();
      read.value = { isSuccess: true, isError: false, data: { allowed: true, on: true } };
      load();
      read.value = OFF;
      load();
      expect(replace.mock.calls).toEqual([[PLAIN], [PLAIN]]);
    });

    it("acts once when React runs the effect twice", () => {
      read.value = OFF;
      render(
        <StrictMode>
          <PreviewGate>
            <p>new app</p>
          </PreviewGate>
        </StrictMode>,
      );
      expect(replace.mock.calls).toEqual([[PLAIN]]);
    });
  });
});
