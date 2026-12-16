import { afterEach, describe, expect, it, vi } from "vitest";

const device = vi.hoisted(() => ({
  modelName: "iPhone 17" as string | null,
  deviceName: "Sam's iPhone" as string | null,
}));
const platform = vi.hoisted(() => ({ OS: "ios" }));
vi.mock("expo-device", () => device);
vi.mock("react-native", () => ({ Platform: platform }));

const { readClientDevice } = await import("./client-device");

afterEach(() => {
  platform.OS = "ios";
  device.modelName = "iPhone 17";
});

describe("readClientDevice (#6564)", () => {
  it("names the model, never the phone's own name", () => {
    expect(readClientDevice()).toBe("iPhone 17");
  });

  it("sends nothing without a model", () => {
    device.modelName = null;
    expect(readClientDevice()).toBeUndefined();
    device.modelName = "  ";
    expect(readClientDevice()).toBeUndefined();
  });

  it("sends nothing off iOS and Android", () => {
    platform.OS = "web";
    expect(readClientDevice()).toBeUndefined();
  });
});
