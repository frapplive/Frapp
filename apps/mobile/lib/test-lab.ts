import { requireOptionalNativeModule } from "expo";
import * as Device from "expo-device";
import { Platform } from "react-native";

/**
 * Whether this install is running on Google Play's pre-launch robot, a
 * Firebase Test Lab device (#3749).
 *
 * Google Play's pre-launch report runs every uploaded Android build on Test
 * Lab. Two signals answer, either one enough:
 *
 *  - **An x86 CPU.** Play's device names itself a phone (a "OnePlus8Pro" at
 *    288x448) but lists `x86_64` and `x86` among its instruction sets: it is
 *    an emulator. Proven by the probe tags shipped 2026-12-02: all 23 of the
 *    robot's events in Sentry in the 14 days to 2026-12-10 listed them, and
 *    no member's Android phone in those days did (each listed `arm64-v8a`
 *    alone). Read through `expo-device`, which every binary
 *    already has, so it reaches every installed build by update.
 *  - **`firebase.test.lab` = `"true"`.** Firebase documents this Android
 *    system setting as how an app tells it is under test
 *    (https://firebase.google.com/docs/test-lab/android/android-studio), so
 *    the app's own Expo module (`modules/test-lab`) reads it. Play's
 *    pre-launch device hasn't set it (0.16.0 builds 15 to 17 and 0.18.0
 *    build 25 all read `false`), but a Test Lab run started by hand does.
 *
 * The module is optional on purpose: Expo Go and a development client built
 * before it run this JS too, and a hard `requireNativeModule` would crash
 * them at launch. iOS, a missing module, and a read that throws all answer
 * `false` for the setting. Apple's review devices are told apart in
 * `sentry/options.ts` instead, from the kernel Sentry already reads.
 */
type TestLabModule = { isTestLab(): boolean };

/** The instruction sets no phone a member carries reports (#3749). */
const EMULATOR_ABIS = new Set(["x86", "x86_64"]);

let cached: boolean | undefined;

export function isFirebaseTestLab(): boolean {
  if (cached !== undefined) return cached;
  cached = readTestLab();
  return cached;
}

function readTestLab(): boolean {
  if (Platform.OS !== "android") return false;
  return hasEmulatorCpu() || readsTestLabSetting();
}

function hasEmulatorCpu(): boolean {
  try {
    return (Device.supportedCpuArchitectures ?? []).some((abi) =>
      EMULATOR_ABIS.has(abi),
    );
  } catch {
    return false;
  }
}

function readsTestLabSetting(): boolean {
  try {
    const native = requireOptionalNativeModule<TestLabModule>("FrappTestLab");
    return (
      typeof native?.isTestLab === "function" && native.isTestLab() === true
    );
  } catch {
    return false;
  }
}

/** Tests only. */
export function resetTestLabForTests(): void {
  cached = undefined;
}
