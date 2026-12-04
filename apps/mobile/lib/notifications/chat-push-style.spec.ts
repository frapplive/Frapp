import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawsChatPushes } from "./chat-push-style";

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
