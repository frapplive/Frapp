// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearFrameCopy,
  FRAME_STORAGE_KEY,
  frameCopyScript,
  keepFrameCopy,
} from "@/lib/shell-cache/frame-copy";
import { closeShellCache } from "@/lib/shell-cache/shell-cache-clear";

vi.mock("next/navigation", () => ({
  usePathname: () => "/chat",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const access = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  return {
    useShellLook: () => shellLook(access.current as never, ["members:view"]),
  };
});
vi.mock("@repo/hooks", async (actual) => ({
  ...(await actual<typeof import("@repo/hooks")>()),
  useUserSettings: () => ({ data: { shape: "crisp" } }),
  useUpdateUserSettings: () => ({ mutateAsync: vi.fn() }),
}));

import { AppFrame } from "./app-frame";
import { KeepFrame } from "./keep-frame";
import { frameCopyCss } from "./frame-copy-css";
import { COUNCIL_ROWS } from "./sidebar-look";

/** The page's own script, run as the browser runs it. */
const runScript = () => (0, eval)(frameCopyScript()) as void;

const row = (key: string) =>
  document.querySelector<HTMLElement>(`[data-frame-row="${key}"]`)!;
const shows = (key: string) => getComputedStyle(row(key)).display !== "none";

const MEMBER = {
  accent: { "--accent-text": "#7fb2ff" },
  shape: "soft",
  rows: new Set(["messages", "calendar", "resources", "more"]),
} as const;

/**
 * What a browser keeps of the last visit's shell, so the empty frame has
 * this member's rows, colour and density from its first paint.
 */
describe("the frame's copy", () => {
  afterEach(() => {
    cleanup();
    clearFrameCopy();
    document.cookie = "frapp_chat_members_hidden=; Path=/; Max-Age=0";
  });

  it("draws a chapter's rows, and none of a council's, before anything is kept", () => {
    runScript();
    render(<AppFrame />);
    expect(shows("calendar")).toBe(true);
    for (const { key } of COUNCIL_ROWS) expect(shows(key)).toBe(false);
  });

  // Calendar stood twice on a chapter's start: the copy was kept before a
  // council had a Calendar of its own, so it said nothing of that row.
  it("hides a council's row that an older build's copy doesn't name", () => {
    keepFrameCopy(
      frameCopyCss(MEMBER).replace(
        '[data-app-frame] [data-frame-row="council-calendar"]{display:none}',
        "",
      ),
    );
    runScript();
    expect(document.head.textContent).not.toContain("council-calendar");
    render(<AppFrame />);
    expect(shows("calendar")).toBe(true);
    expect(shows("council-calendar")).toBe(false);
  });

  it("is kept by the running shell, so a council's next load has its own rows", () => {
    access.current = { kind: "council", enabled_modules: {} };
    const shell = render(<KeepFrame accent={{ "--accent-text": "#7fb2ff" }} />);
    shell.unmount();
    runScript();
    render(<AppFrame />);
    expect(shows("calendar")).toBe(false);
    expect(shows("resources")).toBe(false);
    expect(localStorage.getItem(FRAME_STORAGE_KEY)).toContain("#7fb2ff");
    expect(localStorage.getItem(FRAME_STORAGE_KEY)).toContain(
      `[data-frame-row="chapters"]{display:revert-layer}`,
    );
  });

  it("leaves out a place the member's space doesn't have", () => {
    keepFrameCopy(
      frameCopyCss({ ...MEMBER, rows: new Set(["messages", "more"]) }),
    );
    runScript();
    render(<AppFrame />);
    expect(shows("calendar")).toBe(false);
    expect(shows("resources")).toBe(false);
    expect(shows("more")).toBe(true);
  });

  it("sets the chapter's colour and the density on the frame alone, never on the page", () => {
    const css = frameCopyCss({ ...MEMBER, shape: "crisp" });
    expect(css).toContain("[data-app-frame]{--accent-text:#7fb2ff;}");
    expect(css).toMatch(/\[data-app-frame\] \{ --fr-spacing-/);
    expect(css).not.toContain(":root");
  });

  it("hides Members for someone who closed it, before React can read the cookie", () => {
    document.cookie = "frapp_chat_members_hidden=1; Path=/";
    runScript();
    expect(document.head.textContent).toContain(
      "[data-app-frame] [data-frame-members]{display:none}",
    );
  });

  it("goes with the shell cache on sign-out, from storage and from the open page", () => {
    keepFrameCopy(frameCopyCss(MEMBER));
    runScript();
    expect(document.getElementById("frapp-frame-copy")).not.toBeNull();
    closeShellCache();
    expect(localStorage.getItem(FRAME_STORAGE_KEY)).toBeNull();
    expect(document.getElementById("frapp-frame-copy")).toBeNull();
  });

  it("is read by the shell's page, ahead of the frame", () => {
    const layout = readFileSync("app/(frapp)/(shell)/layout.tsx", "utf8");
    const script = layout.indexOf("frameCopyScript()");
    expect(script).toBeGreaterThan(-1);
    expect(script).toBeLessThan(layout.indexOf("<AppGate>"));
  });
});
