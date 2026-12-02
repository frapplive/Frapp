import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";

const downloads = vi.hoisted(() => ({
  data: undefined as
    | Record<
        "windows" | "mac" | "linux",
        { version: string; file: string } | null
      >
    | undefined,
  reads: 0,
}));
const account = vi.hoisted(() => ({
  isPending: false,
  data: undefined as
    | { desktop_app_windows: boolean; desktop_app_mac: boolean }
    | undefined,
}));
vi.mock("@repo/hooks", () => ({
  useDesktopDownloads: () => {
    downloads.reads += 1;
    return { data: downloads.data };
  },
  useUserSettings: () => ({ isPending: account.isPending, data: account.data }),
}));

import {
  GET_THE_DESKTOP_APP_LABEL,
  GetTheDesktopAppBar,
} from "./get-the-desktop-app-bar";
import {
  desktopPlatform,
  GET_THE_DESKTOP_APP_DISMISSED_STORAGE_KEY,
  resetGetTheDesktopAppForTests,
} from "@/lib/desktop/get-the-desktop-app";

function onComputer(userAgent: string, maxTouchPoints = 0) {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
  // jsdom has no touch screen to report.
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    get: () => maxTouchPoints,
  });
}

const OUT = {
  windows: { version: "0.1.1", file: "Frapp-Setup-0.1.1.exe" },
  mac: null,
  linux: null,
};
const LINUX =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

beforeEach(() => {
  window.localStorage.clear();
  resetGetTheDesktopAppForTests();
  downloads.data = OUT;
  downloads.reads = 0;
  account.isPending = false;
  account.data = { desktop_app_windows: false, desktop_app_mac: false };
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.frapp.live");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  delete (window as { frappDesktop?: unknown }).frappDesktop;
});

const bar = () =>
  screen.queryByRole("region", { name: GET_THE_DESKTOP_APP_LABEL });

describe("Get the desktop app bar (#6423)", () => {
  it("offers the newest Windows installer in a browser on Windows, leading with the unread count", () => {
    onComputer(WINDOWS);
    render(<GetTheDesktopAppBar />);

    expect(bar()?.textContent).toContain(
      "See unread messages on your taskbar and get notifications with the Frapp desktop app.",
    );
    expect(
      screen
        .getByRole("link", { name: "Download for Windows" })
        .getAttribute("href"),
    ).toBe("https://api.frapp.live/v1/desktop/downloads/windows");
  });

  it("offers the Mac app on a Mac only once a Mac version is out", () => {
    onComputer(MAC);
    const none = render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
    none.unmount();

    downloads.data = {
      windows: null,
      mac: { version: "0.1.1", file: "Frapp-0.1.1-universal.dmg" },
      linux: null,
    };
    render(<GetTheDesktopAppBar />);
    expect(bar()?.textContent).toContain("on your Dock");
    expect(
      screen
        .getByRole("link", { name: "Download for Mac" })
        .getAttribute("href"),
    ).toBe("https://api.frapp.live/v1/desktop/downloads/mac");
  });

  it("shows nothing until the answer is in, and nothing when no version is out", () => {
    onComputer(WINDOWS);
    downloads.data = undefined;
    const waiting = render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
    waiting.unmount();

    downloads.data = { windows: null, mac: null, linux: null };
    render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
  });

  it("offers the Linux app on Linux once one is out, and promises no unread mark", () => {
    onComputer(LINUX);
    const none = render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
    none.unmount();

    downloads.data = {
      windows: null,
      mac: null,
      linux: { version: "0.1.3100", file: "Frapp-0.1.3100.AppImage" },
    };
    render(<GetTheDesktopAppBar />);
    expect(bar()?.textContent).toContain(
      "Keep chat in its own window and get notifications with the Frapp desktop app.",
    );
    expect(
      screen
        .getByRole("link", { name: "Download for Linux" })
        .getAttribute("href"),
    ).toBe("https://api.frapp.live/v1/desktop/downloads/linux");
  });

  it("stays off a phone, an iPad and a Chromebook, without asking the API", () => {
    for (const [agent, touch] of [
      [IPHONE, 5],
      // An iPad says it is a Mac.
      [MAC, 5],
      ["Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) Chrome/142", 0],
    ] as const) {
      onComputer(agent, touch);
      const view = render(<GetTheDesktopAppBar />);
      expect(bar()).toBeNull();
      view.unmount();
      vi.restoreAllMocks();
    }
    expect(downloads.reads).toBe(0);
  });

  it("stays out of the desktop app itself", () => {
    onComputer(WINDOWS);
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: () => Promise.resolve(true),
    };
    render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
    expect(downloads.reads).toBe(0);
  });

  it("names Frapp Staging on staging", () => {
    onComputer(WINDOWS);
    vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      hostname: "app.staging.frapp.live",
    });
    render(<GetTheDesktopAppBar />);
    expect(bar()?.textContent).toContain("the Frapp Staging desktop app");
  });

  it("stays dismissed: gone at once, and on the next page load", () => {
    onComputer(WINDOWS);
    const first = render(<GetTheDesktopAppBar />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Dismiss the Get the desktop app suggestion",
      }),
    );
    expect(bar()).toBeNull();
    expect(
      window.localStorage.getItem(GET_THE_DESKTOP_APP_DISMISSED_STORAGE_KEY),
    ).toBe("1");
    first.unmount();

    resetGetTheDesktopAppForTests();
    render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
  });

  it("closes once Download is pressed: the member has acted on it", () => {
    onComputer(WINDOWS);
    render(<GetTheDesktopAppBar />);
    const link = screen.getByRole("link", { name: "Download for Windows" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(bar()).toBeNull();
  });
});

describe("Open in the desktop app (#6491)", () => {
  function onStaging(pathname: string, search: string) {
    vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      hostname: "app.staging.frapp.live",
      pathname,
      search,
    });
  }
  const CHANNEL = "0b0e3a52-6a5e-4f0e-9d0b-3a1f4f1f2a11";

  it("offers Open, with a quiet Download, to a member who uses the app on this kind of computer", () => {
    onComputer(WINDOWS);
    account.data = { desktop_app_windows: true, desktop_app_mac: false };
    render(<GetTheDesktopAppBar />);

    expect(bar()?.textContent).toContain(
      "get notifications in the Frapp desktop app.",
    );
    expect(
      screen
        .getByRole("link", { name: "Open in the desktop app" })
        .getAttribute("href"),
    ).toBe("frapp-desktop://open");
    expect(
      screen.getByRole("link", { name: "Download" }).getAttribute("href"),
    ).toBe("https://api.frapp.live/v1/desktop/downloads/windows");
    expect(screen.queryByRole("link", { name: "Download for Windows" })).toBeNull();
  });

  it("keeps Download for a member who has the app only on the other kind of computer", () => {
    onComputer(WINDOWS);
    account.data = { desktop_app_windows: false, desktop_app_mac: true };
    render(<GetTheDesktopAppBar />);
    expect(screen.getByRole("link", { name: "Download for Windows" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open in the desktop app" })).toBeNull();
  });

  it("offers Open even when no version is out to download", () => {
    onComputer(WINDOWS);
    downloads.data = { windows: null, mac: null, linux: null };
    account.data = { desktop_app_windows: true, desktop_app_mac: false };
    render(<GetTheDesktopAppBar />);
    expect(screen.getByRole("link", { name: "Open in the desktop app" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Download" })).toBeNull();
  });

  it("shows nothing until the account answers, and falls back to Download when it can't", () => {
    onComputer(WINDOWS);
    account.isPending = true;
    account.data = undefined;
    const waiting = render(<GetTheDesktopAppBar />);
    expect(bar()).toBeNull();
    waiting.unmount();

    account.isPending = false;
    render(<GetTheDesktopAppBar />);
    expect(screen.getByRole("link", { name: "Download for Windows" })).toBeTruthy();
  });

  it("opens the staging app on the channel in view, then closes", () => {
    onComputer(WINDOWS);
    onStaging("/chat", `?channel=${CHANNEL}`);
    account.data = { desktop_app_windows: true, desktop_app_mac: false };
    render(<GetTheDesktopAppBar />);
    const link = screen.getByRole("link", { name: "Open in the desktop app" });
    expect(link.getAttribute("href")).toBe("frapp-desktop-staging://open");
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(link.getAttribute("href")).toBe(
      `frapp-desktop-staging://open?channel=${CHANNEL}`,
    );
    expect(bar()).toBeNull();
  });

  it("names no channel from any other page", () => {
    onComputer(WINDOWS);
    onStaging("/calendar", `?channel=${CHANNEL}`);
    account.data = { desktop_app_windows: true, desktop_app_mac: false };
    render(<GetTheDesktopAppBar />);
    const link = screen.getByRole("link", { name: "Open in the desktop app" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(link.getAttribute("href")).toBe("frapp-desktop-staging://open");
  });
});

describe("desktopPlatform", () => {
  it("reads Windows and Mac, and nothing else", () => {
    expect(desktopPlatform(WINDOWS, 0)).toBe("windows");
    // A Windows laptop with a touch screen is still a computer.
    expect(desktopPlatform(WINDOWS, 10)).toBe("windows");
    expect(desktopPlatform(MAC, 0)).toBe("mac");
    expect(desktopPlatform(MAC, 5)).toBeNull();
    expect(desktopPlatform(IPHONE, 5)).toBeNull();
    expect(
      desktopPlatform(
        "Mozilla/5.0 (Linux; Android 16; Pixel Tablet) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36",
        5,
      ),
    ).toBeNull();
    expect(
      desktopPlatform("Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) Chrome/142", 0),
    ).toBeNull();
    expect(desktopPlatform(LINUX, 0)).toBe("linux");
    expect(desktopPlatform(null, 0)).toBeNull();
  });
});
