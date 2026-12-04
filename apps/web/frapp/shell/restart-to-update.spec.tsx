import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const downloads = vi.hoisted(() => ({
  data: { windows: { version: "0.1.3120", file: "x.exe" }, mac: null, linux: null } as Record<
    string,
    { version: string; file: string } | null
  >,
}));
vi.mock("@repo/hooks", () => ({
  useDesktopDownloads: () => ({ data: downloads.data }),
}));

import { RESTART_TO_UPDATE_WORDS } from "@/lib/desktop/update-ready";
import { DOWNLOAD_THE_UPDATE_WORD, RestartToUpdate } from "./restart-to-update";

afterEach(() => {
  delete (window as { frappDesktop?: unknown }).frappDesktop;
});

type Status = { updates: boolean; ready: string | null; failing: boolean };
const shell = (status: Status, restartToUpdate = vi.fn()) => {
  (window as { frappDesktop?: unknown }).frappDesktop = {
    openExternal: async () => true,
    version: "0.1.3000",
    platform: "win32",
    updateStatus: async () => status,
    restartToUpdate,
  };
  return restartToUpdate;
};

describe("Restart to update in the new Frapp's sidebar", () => {
  it("draws nothing in a browser, or while the app is updating itself with nothing waiting", async () => {
    const browser = render(<RestartToUpdate form="full" />);
    await act(async () => {});
    expect(browser.container.innerHTML).toBe("");
    browser.unmount();

    shell({ updates: true, ready: null, failing: false });
    const idle = render(<RestartToUpdate form="full" />);
    await act(async () => {});
    expect(idle.container.innerHTML).toBe("");
  });

  it("restarts the app onto the waiting update when pressed", async () => {
    const restart = shell({ updates: true, ready: "0.1.3120", failing: false });
    render(<RestartToUpdate form="full" />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: RESTART_TO_UPDATE_WORDS.restart }));
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it("names the version on the rail's symbol", async () => {
    shell({ updates: true, ready: "0.1.3120", failing: false });
    render(<RestartToUpdate form="rail" />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Restart to update to 0.1.3120" })).toBeTruthy();
  });

  it("offers the download to a copy whose updating keeps failing, only while it is behind", async () => {
    shell({ updates: true, ready: null, failing: true });
    const behind = render(<RestartToUpdate form="full" />);
    await act(async () => {});
    expect(screen.getByRole("link", { name: DOWNLOAD_THE_UPDATE_WORD }).getAttribute("href")).toContain(
      "/v1/desktop/downloads/windows",
    );
    behind.unmount();

    downloads.data = { windows: { version: "0.1.3000", file: "x.exe" }, mac: null, linux: null };
    shell({ updates: true, ready: null, failing: true });
    const current = render(<RestartToUpdate form="full" />);
    await act(async () => {});
    expect(current.container.innerHTML).toBe("");
  });
});
