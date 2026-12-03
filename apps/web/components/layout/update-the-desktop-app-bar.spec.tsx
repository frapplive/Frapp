import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) FrappStaging/0.1.0 Chrome/142.0.0.0 Electron/45.5.0 Safari/537.36";

const downloads = vi.hoisted(() => ({
  data: undefined as
    | Record<string, { version: string; file: string } | null>
    | undefined,
  options: undefined as unknown,
}));
vi.mock("@repo/hooks", () => ({
  useDesktopDownloads: (options: unknown) => {
    downloads.options = options;
    return { data: downloads.data };
  },
}));

import {
  RESTART_TO_UPDATE_LABEL,
  UPDATE_THE_DESKTOP_APP_LABEL,
  UpdateTheDesktopAppBar,
} from "./update-the-desktop-app-bar";
import { desktopVersionIsBehind } from "@/lib/desktop/get-the-desktop-app";

const inApp = (version: string | undefined) => {
  (window as { frappDesktop?: unknown }).frappDesktop = {
    openExternal: async () => true,
    ...(version === undefined ? {} : { version }),
  };
};
const bar = () =>
  screen.queryByRole("region", { name: UPDATE_THE_DESKTOP_APP_LABEL });

beforeEach(() => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(WINDOWS);
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.frapp.live");
  downloads.data = {
    windows: { version: "0.1.3038", file: "Frapp-Setup-0.1.3038.exe" },
    mac: null,
    linux: null,
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  delete (window as { frappDesktop?: unknown }).frappDesktop;
});

describe("Update the desktop app bar (#6593)", () => {
  it("tells an install that never updated, with both versions and the download", () => {
    inApp("0.1.0");
    render(<UpdateTheDesktopAppBar />);
    expect(bar()?.textContent).toContain(
      "A newer Frapp is out. You have 0.1.0; the newest is 0.1.3038.",
    );
    expect(
      screen
        .getByRole("link", { name: "Download the update" })
        .getAttribute("href"),
    ).toBe("https://api.frapp.live/v1/desktop/downloads/windows");
    // The app stays open for weeks, so the answer is asked for again.
    expect(downloads.options).toEqual({ refetchInterval: 60 * 60 * 1000 });
  });

  it("stays away from an app on the newest version, and from a browser", () => {
    inApp("0.1.3038");
    const current = render(<UpdateTheDesktopAppBar />);
    expect(bar()).toBeNull();
    current.unmount();

    delete (window as { frappDesktop?: unknown }).frappDesktop;
    render(<UpdateTheDesktopAppBar />);
    expect(bar()).toBeNull();
  });

  it("stays away when no version is out for this computer, or the app names none", () => {
    inApp("0.1.0");
    downloads.data = { windows: null, mac: null, linux: null };
    const none = render(<UpdateTheDesktopAppBar />);
    expect(bar()).toBeNull();
    none.unmount();

    downloads.data = {
      windows: { version: "0.1.3038", file: "x" },
      mac: null,
      linux: null,
    };
    inApp(undefined);
    render(<UpdateTheDesktopAppBar />);
    expect(bar()).toBeNull();
  });

  it("closes until the page loads again", () => {
    inApp("0.1.0");
    render(<UpdateTheDesktopAppBar />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Dismiss the Update the desktop app notice",
      }),
    );
    expect(bar()).toBeNull();
  });

  it("compares versions part by part", () => {
    expect(desktopVersionIsBehind("0.1.0", "0.1.3038")).toBe(true);
    expect(desktopVersionIsBehind("0.1.999", "0.1.1000")).toBe(true);
    expect(desktopVersionIsBehind("0.1.3038", "0.1.3038")).toBe(false);
    expect(desktopVersionIsBehind("0.2.0", "0.1.3038")).toBe(false);
    expect(desktopVersionIsBehind("", "0.1.3038")).toBe(false);
    expect(desktopVersionIsBehind("0.1.0", undefined)).toBe(false);
  });
});

describe("Restart to update (Paul, 2026-12-03)", () => {
  it("leaves an app that updates itself alone: no download line for each release", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: async () => true,
      version: "0.1.3000",
      takeUpdateProblem: async () => null,
    };
    render(<UpdateTheDesktopAppBar />);
    expect(bar()).toBeNull();
  });

  it("offers Restart to update once the app says an update is waiting, and nothing before", async () => {
    let waiting: string | null = null;
    const restartToUpdate = vi.fn();
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: async () => true,
      version: "0.1.3000",
      takeUpdateProblem: async () => null,
      updateReady: async () => waiting,
      restartToUpdate,
    };
    const first = render(<UpdateTheDesktopAppBar />);
    await act(async () => {});
    expect(bar()).toBeNull();
    first.unmount();

    waiting = "0.1.3120";
    render(<UpdateTheDesktopAppBar />);
    await act(async () => {});
    expect(bar()?.textContent).toContain("Version 0.1.3120 is ready.");
    // Never the download, however far behind the offered version is.
    expect(screen.queryByRole("link", { name: "Download the update" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: RESTART_TO_UPDATE_LABEL }));
    expect(restartToUpdate).toHaveBeenCalledTimes(1);
  });
});
