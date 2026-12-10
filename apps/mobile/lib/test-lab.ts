import { requireOptionalNativeModule } from "expo";
import * as Device from "expo-device";
import { Platform } from "react-native";

/**
 * Whether this install is running on a Firebase Test Lab device (#3749).
 *
 * Google Play's pre-launch report runs every uploaded build on Test Lab, and
 * Test Lab marks its devices with the Android system setting
 * `firebase.test.lab` = `"true"`, which Firebase documents as the way an app
 * tells it is under test there, pre-launch reports included
 * (https://firebase.google.com/docs/test-lab/android/android-studio,
 * https://firebase.google.com/docs/test-lab/troubleshooting). Reading
 * `Settings.System` needs native code, so the app's own Expo module
 * (`modules/test-lab`) does it.
 *
 * The module is optional on purpose. No store update reaches a binary
 * without it (the module is a native input, so it came with `expo.version`
 * 0.16.0), but Expo Go and a development client built before it run this JS
 * too, and a hard `requireNativeModule` would crash them at launch. A missing
 * module, iOS (Play's pre-launch report is Android), or a read that throws all
 * answer `false`: a real member's phone is never filed as a robot.
 */
type TestLabModule = { isTestLab(): boolean };

let cached: boolean | undefined;

export function isFirebaseTestLab(): boolean {
  if (cached !== undefined) return cached;
  cached = readTestLab();
  return cached;
}

function readTestLab(): boolean {
  if (Platform.OS !== "android") return false;
  try {
    const native = requireOptionalNativeModule<TestLabModule>("FrappTestLab");
    return (
      typeof native?.isTestLab === "function" && native.isTestLab() === true
    );
  } catch {
    return false;
  }
}

/**
 * Sentry tags that show what this Android device reports about itself, beside
 * {@link isFirebaseTestLab}'s answer (#3749).
 *
 * A diagnostic. Play's pre-launch device reported as `staging` on Frapp
 * Staging 0.16.0 builds 15, 16 and 17, although build 17's Gradle log shows
 * `modules/test-lab` compiled and linked with no minify step: on that device
 * `firebase.test.lab` isn't `"true"`. These tags record what it does carry, so
 * the robot check is keyed on a signal seen on Play's device rather than a
 * guessed one. They come from `expo-device`, which every binary already has,
 * so they reach the robot by update with no new native code:
 *
 *  - `device_is_device`: `false` when Expo's emulator check matches (generic
 *    or `sdk` products, `goldfish` / `ranchu` hardware, among others). Play's
 *    device runs x86 code under a phone's model name, so this is the first
 *    candidate.
 *  - `android_abis`: the CPU instruction sets. Every Play robot event so far
 *    listed x86 ones, which no phone a member carries has.
 *  - `android_product`, `android_design`, `android_fingerprint`: the build
 *    identity, for a signal neither of the above catches.
 *
 * None of it names a person: it describes the phone model and OS build, as
 * Sentry's own device context does. Remove once the robot check uses a proven
 * signal. `{}` on iOS, where Play's robot never runs.
 */
export function testLabProbeTags(): Record<string, string> {
  if (Platform.OS !== "android") return {};
  const tags: Record<string, string> = {
    test_lab_is_robot: String(isFirebaseTestLab()),
  };
  const fields: [string, unknown][] = [
    ["device_is_device", Device.isDevice],
    ["android_abis", Device.supportedCpuArchitectures?.join(",")],
    ["android_product", Device.productName],
    ["android_design", Device.designName],
    ["android_fingerprint", Device.osBuildFingerprint],
  ];
  for (const [key, value] of fields) {
    if (typeof value === "string" || typeof value === "boolean") {
      // Sentry drops a tag value over 200 characters.
      tags[key] = String(value).slice(0, 200);
    }
  }
  return tags;
}

/** Tests only. */
export function resetTestLabForTests(): void {
  cached = undefined;
}
