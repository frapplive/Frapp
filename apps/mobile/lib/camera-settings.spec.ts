import { Linking } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { offerCameraSettings } from "./camera-settings";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    Linking: { openSettings: vi.fn(async () => undefined) },
  };
});

describe("offerCameraSettings (#6464)", () => {
  it("offers Cancel and Open Settings, which opens the app's Settings", () => {
    const alert = vi.fn();
    offerCameraSettings("Allow camera access.", alert);

    const [title, message, buttons] = alert.mock.calls[0]! as [
      string,
      string,
      { text: string; style?: string; onPress?: () => void }[],
    ];
    expect(title).toBe("Camera is off for Frapp");
    expect(message).toBe("Allow camera access.");
    expect(buttons.map((button) => button.text)).toEqual([
      "Cancel",
      "Open Settings",
    ]);
    expect(buttons[0]!.style).toBe("cancel");
    buttons[1]!.onPress!();
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  });
});
