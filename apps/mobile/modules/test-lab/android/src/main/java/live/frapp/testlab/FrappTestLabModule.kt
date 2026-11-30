package live.frapp.testlab

import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Whether this install runs on a Firebase Test Lab device, which is where
 * Google Play's pre-launch report runs every uploaded build (#3749).
 *
 * Test Lab sets the system setting `firebase.test.lab` to "true", and Firebase
 * documents reading it as the way an app tells it is under test there:
 * https://firebase.google.com/docs/test-lab/android/android-studio
 *
 * Read by `lib/test-lab.ts`, which files the robot's Sentry events under their
 * own environment so they never page as a member's failure.
 */
class FrappTestLabModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FrappTestLab")

    Function("isTestLab") {
      val resolver = appContext.reactContext?.contentResolver
      resolver != null && Settings.System.getString(resolver, "firebase.test.lab") == "true"
    }
  }
}
