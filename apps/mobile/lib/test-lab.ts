import { requireOptionalNativeModule } from "expo";
import * as Device from "expo-device";
import { Platform } from "react-native";

/**
 * Whether this install is running on Google Play's pre-launch robot, a
 * Firebase Test Lab device (#3749).
 *
 * Two signals answer, either one enough (the evidence for each is in
 * `spec/behavior/observability.md` § Test Lab devices):
 *
 *  - **A phone maker's name on an x86 CPU.** Play's device is an emulator
 *    that calls itself a OnePlus phone while listing `x86_64` and `x86`
 *    instruction sets. No phone maker's Android phone a member carries runs
 *    on x86, while the x86 Android devices that are real (an Intel
 *    Chromebook, Android Studio's emulator) carry Google's own brand, so
 *    those are left alone. And only a store build (`production`, `staging`)
 *    asks at all: a development or Maestro `e2e` build on an emulator keeps
 *    its own environment and its PostHog. Read through `expo-device`, so it
 *    reaches every installed build of this runtime by update.
 *  - **`firebase.test.lab` = `"true"`.** Firebase's documented marker, read
 *    by the app's own Expo module (`modules/test-lab`). Play's pre-launch
 *    device doesn't set it, but a Test Lab run started by hand does.
 *
 * The module is optional on purpose: Expo Go and a development client built
 * before it run this JS too, and a hard `requireNativeModule` would crash
 * them at launch. iOS, a missing module, and a read that throws all answer
 * `false`. Apple's review iPhones are told apart in `sentry/options.ts`
 * instead, from the kernel Sentry reads with each event.
 */
type TestLabModule = { isTestLab(): boolean };

const EMULATOR_ABIS = new Set(["x86", "x86_64"]);
/** The build profiles members install from the stores (`eas.json`). */
const STORE_PROFILES = new Set(["production", "staging"]);

let cached: boolean | undefined;

export function isFirebaseTestLab(): boolean {
  if (cached !== undefined) return cached;
  cached = readTestLab();
  return cached;
}

function readTestLab(): boolean {
  if (Platform.OS !== "android") return false;
  return isPhoneMakerOnX86() || readsTestLabSetting();
}

function isPhoneMakerOnX86(): boolean {
  if (!STORE_PROFILES.has(process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? "")) {
    return false;
  }
  try {
    const x86 = (Device.supportedCpuArchitectures ?? []).some((abi) =>
      EMULATOR_ABIS.has(abi),
    );
    const brand = Device.brand?.trim().toLowerCase();
    return x86 && !!brand && brand !== "google";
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
