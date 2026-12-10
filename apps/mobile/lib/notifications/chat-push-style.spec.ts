import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chatPushStacks,
  clearChatShortcuts,
  drawsChatPushes,
} from "./chat-push-style";

/**
 * What the phone reports as `draws_chat_pushes` (#6035). A wrong `true` makes
 * the API send data-only chat pushes this phone can't show in the background,
 * so only an Android build whose own module says its receiver is live answers
 * `true`, and every other answer is `false`.
 */

const requireModule = vi.mocked(requireOptionalNativeModule);
const originalOS = Platform.OS;

function withModule(module: unknown) {
  requireModule.mockImplementation(() => module as never);
}

afterEach(() => {
  Platform.OS = originalOS;
  requireModule.mockReset();
  requireModule.mockImplementation(() => ({}) as never);
});

describe("drawsChatPushes", () => {
  it("is true on Android when the module's receiver is the live one", () => {
    Platform.OS = "android";
    withModule({ drawsChatPushes: () => true });
    expect(drawsChatPushes()).toBe(true);
    expect(requireModule).toHaveBeenCalledWith("FrappChatPush");
  });

  it("is false when Android routes notifications elsewhere", () => {
    Platform.OS = "android";
    withModule({ drawsChatPushes: () => false });
    expect(drawsChatPushes()).toBe(false);
  });

  it("is false on a build from before the module", () => {
    Platform.OS = "android";
    withModule(null);
    expect(drawsChatPushes()).toBe(false);
  });

  it("is false when the module throws", () => {
    Platform.OS = "android";
    withModule({
      drawsChatPushes: () => {
        throw new Error("boom");
      },
    });
    expect(drawsChatPushes()).toBe(false);
  });

  it("is false on iOS without asking for the module", () => {
    Platform.OS = "ios";
    withModule({ drawsChatPushes: () => true });
    expect(drawsChatPushes()).toBe(false);
    expect(requireModule).not.toHaveBeenCalled();
  });
});

describe("clearChatShortcuts", () => {
  it("asks the Android module to clear the chat shortcuts", () => {
    Platform.OS = "android";
    const clear = vi.fn();
    withModule({ clearChatShortcuts: clear });
    clearChatShortcuts();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a build from before the module", () => {
    Platform.OS = "android";
    withModule(null);
    expect(() => clearChatShortcuts()).not.toThrow();
  });

  it("never throws into sign-out", () => {
    Platform.OS = "android";
    withModule({
      clearChatShortcuts: () => {
        throw new Error("boom");
      },
    });
    expect(() => clearChatShortcuts()).not.toThrow();
  });

  it("does nothing on iOS", () => {
    Platform.OS = "ios";
    const clear = vi.fn();
    withModule({ clearChatShortcuts: clear });
    clearChatShortcuts();
    expect(clear).not.toHaveBeenCalled();
    expect(requireModule).not.toHaveBeenCalled();
  });
});

describe("chatPushStacks (#7079)", () => {
  it("reads each stacked entry's message ids on Android", () => {
    Platform.OS = "android";
    withModule({ chatPushStacks: () => ({ a: ["m1", "m2"], b: ["m3"] }) });
    expect(chatPushStacks()).toEqual(
      new Map([
        ["a", ["m1", "m2"]],
        ["b", ["m3"]],
      ]),
    );
  });

  it("drops an entry that isn't a list of ids", () => {
    Platform.OS = "android";
    withModule({
      chatPushStacks: () => ({ a: ["m1", 2], b: "m3", c: ["m4"] }),
    });
    expect(chatPushStacks()).toEqual(new Map([["c", ["m4"]]]));
  });

  it("is empty on a build from before stacking, on a throw, and on iOS", () => {
    Platform.OS = "android";
    withModule({ drawsChatPushes: () => true });
    expect(chatPushStacks().size).toBe(0);
    withModule({
      chatPushStacks: () => {
        throw new Error("boom");
      },
    });
    expect(chatPushStacks().size).toBe(0);
    Platform.OS = "ios";
    withModule({ chatPushStacks: () => ({ a: ["m1"] }) });
    expect(chatPushStacks().size).toBe(0);
  });
});
