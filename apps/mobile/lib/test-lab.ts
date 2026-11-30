import { requireOptionalNativeModule } from "expo";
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
    return typeof native?.isTestLab === "function" && native.isTestLab() === true;
  } catch {
    return false;
  }
}

/** Tests only. */
export function resetTestLabForTests(): void {
  cached = undefined;
}
