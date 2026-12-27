import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openInTab } from "./open-in-tab";

const URL = "https://files.test/page.pdf";
const open = vi.fn();
const tab = () => ({ opener: window, location: { href: "" }, close: vi.fn() });

beforeEach(() => {
  open.mockReset();
  vi.stubGlobal("open", open);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { frappDesktop?: unknown }).frappDesktop;
});

it("opens the tab inside the press, then sends it to the file", async () => {
  const opened = tab();
  open.mockReturnValue(opened);
  await openInTab(async () => {
    expect(open).toHaveBeenCalledWith("", "_blank");
    return URL;
  });
  expect(opened.location.href).toBe(URL);
  expect(opened.opener).toBeNull();
});

it("closes the tab again when no address comes", async () => {
  const opened = tab();
  open.mockReturnValue(opened);
  await expect(openInTab(async () => null)).rejects.toThrow();
  expect(opened.close).toHaveBeenCalled();
});

it("says so when a browser opened nothing", async () => {
  open.mockReturnValue(null);
  await expect(openInTab(async () => URL)).rejects.toThrow();
});

it("hands the desktop app the address itself, which it opens in the browser", async () => {
  (window as { frappDesktop?: unknown }).frappDesktop = {
    openExternal: vi.fn(),
  };
  // The shell answers every window.open with nothing.
  open.mockReturnValue(null);
  await openInTab(async () => URL);
  expect(open.mock.calls).toEqual([[URL, "_blank", "noopener,noreferrer"]]);
});
