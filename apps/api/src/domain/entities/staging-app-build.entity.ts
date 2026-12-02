/**
 * One Frapp Staging binary a tester can install (#6487): a row of
 * `staging_app_builds`, written by the Staging app workflow
 * (`scripts/ci/record-staging-app-builds.mjs`) once the store serves it.
 */
export interface StagingAppBuild {
  platform: 'ios' | 'android';
  /** The native build number: iOS `CFBundleVersion`, Android `versionCode`. */
  build: number;
  /** `expo.version`, `X.Y.Z`. */
  version: string;
  /** The staging runtime it carries: the version, a dash, twelve hex digits. */
  runtime: string;
  /** The commit it was built from. */
  sha: string;
  installable_at: string;
}

/**
 * The one row of `staging_app_runtime`: the Frapp Staging runtime the Staging
 * app workflow last published an OTA update for (#6487).
 */
export interface StagingAppRuntime {
  id: boolean;
  runtime: string;
  sha: string;
  updated_at: string;
}
