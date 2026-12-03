import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  appCommandStep,
  historyAccelerators,
  historyState,
  parseHistoryStep,
  stepHistory,
  STRIP_IPC,
} from "./history";

function history(back: boolean, forward: boolean) {
  return { canGoBack: () => back, canGoForward: () => forward, goBack: vi.fn(), goForward: vi.fn() };
}

describe("back and forward", () => {
  it("greys each arrow while there is nowhere to go", () => {
    expect(historyState(history(true, false))).toEqual({ back: true, forward: false });
    expect(historyState(history(false, true))).toEqual({ back: false, forward: true });
  });

  it("steps only where there is somewhere to go", () => {
    const h = history(true, false);
    expect(stepHistory(h, "back")).toBe(true);
    expect(h.goBack).toHaveBeenCalledOnce();
    expect(stepHistory(h, "forward")).toBe(false);
    expect(h.goForward).not.toHaveBeenCalled();
  });

  it("takes only the two words from the strip", () => {
    expect(parseHistoryStep("back")).toBe("back");
    expect(parseHistoryStep("forward")).toBe("forward");
    for (const value of ["reload", "", null, undefined, 1, {}]) expect(parseHistoryStep(value)).toBeNull();
  });

  it("answers a mouse's side buttons and nothing else", () => {
    expect(appCommandStep("browser-backward")).toBe("back");
    expect(appCommandStep("browser-forward")).toBe("forward");
    expect(appCommandStep("media-play-pause")).toBeNull();
  });

  it("uses each platform's own keys", () => {
    expect(historyAccelerators("win32")).toEqual({ back: "Alt+Left", forward: "Alt+Right" });
    expect(historyAccelerators("linux")).toEqual({ back: "Alt+Left", forward: "Alt+Right" });
    expect(historyAccelerators("darwin")).toEqual({ back: "Command+[", forward: "Command+]" });
  });
});

describe("the strip's preload", () => {
  it("uses the channels the main process listens and sends on", () => {
    // The sandboxed preload can't import `STRIP_IPC`, so it spells them out.
    const preload = readFileSync(join(__dirname, "../preload/strip.ts"), "utf8");
    expect(preload).toContain(`ipcRenderer.send("${STRIP_IPC.step}"`);
    expect(preload).toContain(`ipcRenderer.on("${STRIP_IPC.state}"`);
    expect(preload).not.toContain("contextBridge");
  });
});
