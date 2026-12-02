import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isFirebaseTestLab,
  resetTestLabForTests,
  testLabProbeTags,
} from "./test-lab";

/**
 * Test Lab attribution (#3749). What these pin: only an Android binary whose
 * own module reads `firebase.test.lab` as true is a robot, and every other
 * answer (iOS, a build from before the module, a module that throws) is a
 * member's phone.
 */

const memberPhone = {
  isDevice: true,
  supportedCpuArchitectures: ["arm64-v8a", "armeabi-v7a"] as string[] | null,
  productName: "phone" as string | null,
  designName: "phone" as string | null,
  osBuildFingerprint: "brand/phone/phone:14/AB1/1:user/release-keys" as
    string | null,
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

describe("testLabProbeTags", () => {
  beforeEach(() => {
    Object.assign(device, memberPhone);
  });

  it("tags what an Android phone reports, beside the Test Lab answer", () => {
    Platform.OS = "android";
    withModule({ isTestLab: () => false });
    Object.assign(device, {
      isDevice: false,
      supportedCpuArchitectures: ["x86_64", "arm64-v8a", "x86"],
      productName: "sdk_gphone_x86",
      designName: "generic_x86",
      osBuildFingerprint:
        "google/sdk_gphone_x86/generic_x86:11/RSR1/1:user/release-keys",
    });
    expect(testLabProbeTags()).toEqual({
      test_lab_is_robot: "false",
      device_is_device: "false",
      android_abis: "x86_64,arm64-v8a,x86",
      android_product: "sdk_gphone_x86",
      android_design: "generic_x86",
      android_fingerprint:
        "google/sdk_gphone_x86/generic_x86:11/RSR1/1:user/release-keys",
    });
  });

  it("skips what the phone doesn't report, and keeps each value under Sentry's 200 characters", () => {
    Platform.OS = "android";
    withModule(null);
    Object.assign(device, {
      supportedCpuArchitectures: null,
      productName: null,
      osBuildFingerprint: "x".repeat(300),
    });
    const tags = testLabProbeTags();
    expect(tags).not.toHaveProperty("android_abis");
    expect(tags).not.toHaveProperty("android_product");
    expect(tags.test_lab_is_robot).toBe("false");
    expect(tags.android_fingerprint).toHaveLength(200);
  });

  it("is empty on iOS", () => {
    Platform.OS = "ios";
    expect(testLabProbeTags()).toEqual({});
  });
});
