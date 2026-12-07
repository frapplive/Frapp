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

import { RESTART_TO_UPDATE_WORDS } from "@repo/validation";
import { UPDATE_STATUS_POLL_MS } from "@/lib/desktop/update-ready";
import {
  UPDATE_THE_DESKTOP_APP_LABEL,
  UpdateTheDesktopAppBar,
} from "./update-the-desktop-app-bar";
import { desktopVersionIsBehind } from "@/lib/desktop/desktop-versions";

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
  type Status = { updates: boolean; ready: string | null; failing: boolean };
  const reporting = (status: () => Status, restartToUpdate = vi.fn()) => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: async () => true,
      version: "0.1.3000",
      platform: "win32",
      takeUpdateProblem: async () => null,
      updateStatus: async () => status(),
      restartToUpdate,
    };
    return restartToUpdate;
  };

  it("leaves an app from #6595 on alone: no download line for each release", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: async () => true,
      version: "0.1.3000",
      takeUpdateProblem: async () => null,
    };
    render(<UpdateTheDesktopAppBar />);
    expect(bar()).toBeNull();
  });

  it("shows nothing while the app is updating itself, however far behind it is", async () => {
    reporting(() => ({ updates: true, ready: null, failing: false }));
    render(<UpdateTheDesktopAppBar />);
    await act(async () => {});
    expect(bar()).toBeNull();
  });

  it("offers Restart to update once the app says an update waits, found by the minute's ask", async () => {
    vi.useFakeTimers();
    try {
      let status: Status = { updates: true, ready: null, failing: false };
      const restart = reporting(() => status);
      render(<UpdateTheDesktopAppBar />);
      await act(async () => {});
      expect(bar()).toBeNull();

      status = { updates: true, ready: "0.1.3120", failing: false };
      await act(async () => {
        await vi.advanceTimersByTimeAsync(UPDATE_STATUS_POLL_MS);
      });
      expect(bar()?.textContent).toContain("Version 0.1.3120 is ready.");
      expect(screen.queryByRole("link", { name: "Download the update" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: RESTART_TO_UPDATE_WORDS.restart }));
      expect(restart).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks again when the window comes to the front", async () => {
    let status: Status = { updates: true, ready: null, failing: false };
    reporting(() => status);
    render(<UpdateTheDesktopAppBar />);
    await act(async () => {});
    status = { updates: true, ready: "0.1.3120", failing: false };
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(bar()?.textContent).toContain("Version 0.1.3120 is ready.");
  });

  it("falls back to the download when the app's own updating keeps failing", async () => {
    reporting(() => ({ updates: true, ready: null, failing: true }));
    render(<UpdateTheDesktopAppBar />);
    await act(async () => {});
    expect(screen.getByRole("link", { name: "Download the update" })).toBeTruthy();
  });
});
