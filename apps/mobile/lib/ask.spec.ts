import { afterEach, describe, expect, it, vi } from "vitest";
import { Alert } from "react-native";
import { appAlert, ask, currentAsk, hostAsks, settleAsk } from "./ask";

/**
 * #7947: questions go to the app's own dialog while a host is mounted, and
 * to the system alert only where none is (frozen screens, bare tests).
 */
let release: (() => void) | null = null;
afterEach(() => {
  release?.();
  release = null;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("appAlert", () => {
  it("falls back to the system alert with exactly what it was given", () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
    appAlert("Couldn't save.");
    expect(alert).toHaveBeenCalledWith("Couldn't save.");
    expect(currentAsk()).toBeNull();
  });

  it("queues for the host, in order, with OK when no answers are given", () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
    const seen = vi.fn();
    release = hostAsks(seen);
    appAlert("First");
    appAlert("Second", "More");
    expect(alert).not.toHaveBeenCalled();
    expect(seen).toHaveBeenCalledTimes(2);
    const first = currentAsk()!;
    expect(first.title).toBe("First");
    expect(first.buttons).toEqual([{ text: "OK" }]);
    settleAsk(first.id);
    expect(currentAsk()!.title).toBe("Second");
  });

  it("hands what is waiting to the system alert when the last host goes", () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
    release = hostAsks(() => {});
    const leave = vi.fn();
    appAlert("You've been signed out");
    appAlert("Leave?", undefined, [{ text: "Leave", onPress: leave }]);
    expect(alert).not.toHaveBeenCalled();
    release();
    release = null;
    expect(currentAsk()).toBeNull();
    expect(alert).toHaveBeenNthCalledWith(
      1,
      "You've been signed out",
      undefined,
      [{ text: "OK" }],
    );
    expect(alert.mock.calls[1]![0]).toBe("Leave?");
    alert.mock.calls[1]![2]![0]!.onPress?.();
    expect(leave).toHaveBeenCalled();
  });
});

describe("ask", () => {
  it("answers true for the confirming button and false for the way out", async () => {
    release = hostAsks(() => {});
    const yes = ask({
      title: "Delete it?",
      confirmLabel: "Delete",
      destructive: true,
    });
    const asked = currentAsk()!;
    expect(asked.buttons.map((b) => [b.text, b.style])).toEqual([
      ["Cancel", "cancel"],
      ["Delete", "destructive"],
    ]);
    settleAsk(asked.id);
    asked.buttons[1]!.onPress?.();
    await expect(yes).resolves.toBe(true);

    const no = ask({
      title: "Leave?",
      confirmLabel: "Leave",
      cancelLabel: "Keep editing",
    });
    const second = currentAsk()!;
    settleAsk(second.id);
    second.options?.onDismiss?.();
    await expect(no).resolves.toBe(false);
  });
});
