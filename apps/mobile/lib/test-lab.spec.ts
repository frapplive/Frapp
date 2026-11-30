import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isFirebaseTestLab, resetTestLabForTests } from "./test-lab";

/**
 * Test Lab attribution (#3749). What these pin: only an Android binary whose
 * own module reads `firebase.test.lab` as true is a robot, and every other
 * answer (iOS, a build from before the module, a module that throws) is a
 * member's phone.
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
