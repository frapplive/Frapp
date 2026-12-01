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
import { NEW_FRAPP_COOKIE } from "./preview.js";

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
    replace.mockClear();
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
    ["a read that failed", { isSuccess: false, isError: true }],
  ])("sends %s to today's app at the same address, cookie cleared", (_, state) => {
    read.value = state;
    draw();
    expect(screen.queryByText("new app")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/messages?channel=c-1");
    expect(document.cookie).not.toContain(`${NEW_FRAPP_COOKIE}=1`);
  });
});
