import { afterEach, describe, expect, it, vi } from "vitest";

// The start and close switches in the File and tray menus (#7808). Electron
// and the settings file stand in.
const saved = vi.hoisted(() => ({ choice: null as "keep" | "quit" | null, keepOnTaskbar: false }));
vi.mock("electron", () => ({
  app: { getName: () => "Frapp", getLoginItemSettings: () => ({ openAtLogin: false }) },
  Menu: {},
}));
vi.mock("./close-choice-store", () => ({
  loadCloseChoice: () => saved.choice,
  loadKeepOnTaskbar: () => saved.keepOnTaskbar,
  saveCloseChoice: (choice: "keep" | "quit") => {
    saved.choice = choice;
  },
  saveKeepOnTaskbar: (keep: boolean) => {
    saved.keepOnTaskbar = keep;
  },
}));

import { keepOnTaskbarItem, startAndCloseItems } from "./menu";

const realPlatform = process.platform;
const onPlatform = (platform: string): void => {
  Object.defineProperty(process, "platform", { value: platform });
};
afterEach(() => {
  onPlatform(realPlatform);
  saved.choice = null;
  saved.keepOnTaskbar = false;
});

describe("Keep on the taskbar when closed", () => {
  it("is offered on Windows only", () => {
    onPlatform("darwin");
    expect(keepOnTaskbarItem(() => {}, () => {})).toBeNull();
    onPlatform("linux");
    expect(keepOnTaskbarItem(() => {}, () => {})).toBeNull();
    onPlatform("win32");
    expect(keepOnTaskbarItem(() => {}, () => {})?.label).toBe("Keep on the taskbar when closed");
  });

  it("sits after Quit when closing the window in the Windows menus", () => {
    onPlatform("win32");
    expect(startAndCloseItems(() => {}, () => {}).map((item) => item.label)).toEqual([
      "Start Frapp when you sign in",
      "Quit when closing the window",
      "Keep on the taskbar when closed",
    ]);
  });

  it("is greyed while the X quits", () => {
    onPlatform("win32");
    expect(keepOnTaskbarItem(() => {}, () => {})?.enabled).toBe(true);
    saved.choice = "quit";
    expect(keepOnTaskbarItem(() => {}, () => {})?.enabled).toBe(false);
  });

  it("saves the switch, redraws the menus and moves a put-away window", () => {
    onPlatform("win32");
    const onChange = vi.fn();
    const onAwayModeChange = vi.fn();
    const item = keepOnTaskbarItem(onChange, onAwayModeChange);
    item?.click?.({ checked: true } as never, undefined, {} as never);
    expect(saved.keepOnTaskbar).toBe(true);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onAwayModeChange).toHaveBeenCalledOnce();
  });
});
