// Prints the staging variant's runtime version for the checked-out tree (#4917):
// one line that changes whenever the app's native inputs do
// (`stagingRuntimeVersion` in scripts/eas-update.mjs).
//
// The Android walk before every phone update names its compiled app by it
// (mobile-emulator-proof.yml), so this outlives the staging app. A staging
// build by hand exports the line as `FRAPP_STAGING_RUNTIME` in the shell that
// runs `eas build --local`.
import { stagingRuntimeVersion } from "./eas-update.mjs";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

if (isInvokedDirectly(import.meta.url)) {
  const result = stagingRuntimeVersion();
  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  console.log(result.runtime);
}
