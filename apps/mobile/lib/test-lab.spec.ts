import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFirebaseTestLab, resetTestLabForTests } from "./test-lab";

/**
 * Test Lab attribution (#3749). What these pin: an Android store build is the
 * robot when a phone maker's name sits on an x86 CPU (Play's pre-launch
 * device) or its own module reads `firebase.test.lab` as true, and every
 * other answer (iOS, an ARM phone, a Chromebook or emulator under Google's
 * brand, a development build, a read that throws) is a member's phone.
 */

const memberPhone = {
  supportedCpuArchitectures: ["arm64-v8a", "armeabi-v7a"] as string[] | null,
  brand: "samsung" as string | null,
};
// What Play's "OnePlus8Pro" reported on 0.18.0 build 25, 2026-12-10.
const playRobot = {
  supportedCpuArchitectures: [
    "x86_64",
    "arm64-v8a",
    "x86",
    "armeabi-v7a",
    "armeabi",
  ],
  brand: "OnePlus",
};
const device = vi.hoisted(() => ({}) as Record<string, unknown>);
vi.mock("expo-device", () => device);

const requireModule = vi.mocked(requireOptionalNativeModule);
const originalOS = Platform.OS;

function withModule(module: unknown) {
  requireModule.mockImplementation(() => module as never);
}

afterEach(() => {
  vi.unstubAllEnvs();
  Platform.OS = originalOS;
  requireModule.mockReset();
  requireModule.mockImplementation(() => ({}) as never);
  resetTestLabForTests();
});

describe("isFirebaseTestLab", () => {
  beforeEach(() => {
    Object.assign(device, memberPhone);
  });

  it("is true on Play's pre-launch device, a phone maker's name on x86 CPUs, without the setting", () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    Object.assign(device, playRobot);
    expect(isFirebaseTestLab()).toBe(true);
  });

  it("is false on an Intel Chromebook or Android Studio's emulator, which carry Google's brand", () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "production");
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    Object.assign(device, { ...playRobot, brand: "google" });
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("never reads the CPU on a development or e2e build, which runs on emulators", () => {
    for (const profile of ["development", "e2e"]) {
      resetTestLabForTests();
      vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", profile);
      Platform.OS = "android";
      withModule({ isTestLab: () => false });
      Object.assign(device, playRobot);
      expect(isFirebaseTestLab()).toBe(false);
    }
  });

  it("is false on a member's ARM phone", () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    expect(isFirebaseTestLab()).toBe(false);
  });

  it("is false when the phone reports no CPU list or brand", () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    Platform.OS = "android";
    withModule(null);
    Object.assign(device, { supportedCpuArchitectures: null, brand: null });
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
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    withModule({ isTestLab: () => true });
    Object.assign(device, playRobot);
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
