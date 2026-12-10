import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFirebaseTestLab, resetTestLabForTests } from "./test-lab";

/**
 * Test Lab attribution (#3749). What these pin: an Android device is the
 * robot when it lists an x86 CPU (Play's pre-launch device) or its own module
 * reads `firebase.test.lab` as true, and every other answer (iOS, an ARM
 * phone, a build from before the module, a read that throws) is a member's
 * phone.
 */

const memberPhone = {
  supportedCpuArchitectures: ["arm64-v8a", "armeabi-v7a"] as string[] | null,
};
const device = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("expo-device", () => device);

const requireModule = vi.mocked(requireOptionalNativeModule);
const originalOS = Platform.OS;

function withModule(module: unknown) {
  requireModule.mockImplementation(() => module as never);
}

afterEach(() => {
  Platform.OS = originalOS;
  requireModule.mockReset();
  requireModule.mockImplementation(() => ({}) as never);
  resetTestLabForTests();
});

describe("isFirebaseTestLab", () => {
  beforeEach(() => {
    Object.assign(device, memberPhone);
  });

  it("is true on Play's pre-launch device, which lists x86 CPUs, without the setting", () => {
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    // What Play's "OnePlus8Pro" reported on 0.18.0 build 25, 2026-12-10.
    device.supportedCpuArchitectures = [
      "x86_64",
      "arm64-v8a",
      "x86",
      "armeabi-v7a",
      "armeabi",
    ];
    expect(isFirebaseTestLab()).toBe(true);
  });

  it("is false on a member's ARM phone", () => {
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    device.supportedCpuArchitectures = ["arm64-v8a"];
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("is false when the phone reports no CPU list", () => {
    Platform.OS = "android";
    withModule(null);
    device.supportedCpuArchitectures = null;
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("is true on Android when the module reads the Test Lab setting", () => {
    Platform.OS = "android";
    withModule({ isTestLab: () => true });
    expect(isFirebaseTestLab()).toBe(true);
    expect(requireModule).toHaveBeenCalledWith("FrappTestLab");
  });

  it("is false on a member's Android phone", () => {
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("is false on a store build from before the module, rather than crashing", () => {
    Platform.OS = "android";
    withModule(null);
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("is false when the module is present but has no reader", () => {
    Platform.OS = "android";
    withModule({});
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("is false when the native read throws", () => {
    Platform.OS = "android";
    withModule({
      isTestLab: () => {
        throw new Error("content resolver gone");
      },
    });
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("never asks on iOS", () => {
    Platform.OS = "ios";
    withModule({ isTestLab: () => true });
    device.supportedCpuArchitectures = ["x86_64"];
    expect(isFirebaseTestLab()).toBe(false);
    expect(requireModule).not.toHaveBeenCalled();
  });

  it("reads once per launch", () => {
    Platform.OS = "android";
    const isTestLab = vi.fn(() => true);
    withModule({ isTestLab });
    isFirebaseTestLab();
    isFirebaseTestLab();
    expect(isTestLab).toHaveBeenCalledTimes(1);
  });
});
