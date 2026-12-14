import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The mobile Sentry configuration the app actually ships (#1299).
 *
 * Asserted against `buildMobileSentryOptions` rather than against literals, for
 * the reason the API's `sentry-integration.spec.ts` and the web twin both give:
 * a test that asserts against its own copy of the config proves nothing about
 * production, because the copy drifts silently.
 *
 * `options.ts` imports `@sentry/react-native` **for types only**, so this spec
 * loads the real shipped module without pulling in a native binding that does
 * not exist under vitest (where `react-native` is aliased to
 * `react-native-web`).
 *
 * The env gates are read through a fresh module import per test — the reads are
 * inlined by Expo at build time but are live lookups here.
 */

const DSN = "https://examplepublickey@o0.ingest.sentry.io/0";
const MEMBER_EMAIL = "treasurer@chapter.example.edu";
const USER_UUID = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadOptions() {
  return import("./options");
}

describe("DSN gating", () => {
  it("reports no DSN when the variable is unset", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_DSN", undefined as unknown as string);
    const { mobileSentryDsn } = await loadOptions();
    expect(mobileSentryDsn()).toBeUndefined();
  });

  it("treats an empty string as unset rather than passing a malformed DSN", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_DSN", "");
    const { mobileSentryDsn } = await loadOptions();
    expect(mobileSentryDsn()).toBeUndefined();
  });

  it("returns the DSN when configured", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_DSN", DSN);
    const { mobileSentryDsn } = await loadOptions();
    expect(mobileSentryDsn()).toBe(DSN);
  });
});

describe("environment tagging", () => {
  it("defaults to development rather than letting Sentry assume production", async () => {
    // Sentry files an event with no `environment` under `production`. A
    // simulator or Expo Go crash landing beside a real member's would make the
    // frapp-mobile alert thresholds meaningless.
    vi.stubEnv(
      "EXPO_PUBLIC_SENTRY_ENVIRONMENT",
      undefined as unknown as string,
    );
    const { buildMobileSentryOptions } = await loadOptions();
    expect(buildMobileSentryOptions(DSN).environment).toBe("development");
  });

  it("uses the per-profile value from eas.json when set", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    const { buildMobileSentryOptions } = await loadOptions();
    expect(buildMobileSentryOptions(DSN).environment).toBe("staging");
  });

  it("treats an empty value as unset", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "");
    const { buildMobileSentryOptions } = await loadOptions();
    expect(buildMobileSentryOptions(DSN).environment).toBe("development");
  });

  it("files a Test Lab device under test-lab, out of every production and staging rule (#3749)", async () => {
    // Google Play's pre-launch robot runs the production and staging store
    // builds alike; its test network's 504s paged as a sign-in outage
    // (FRAPP-MOBILE-X, 2026-11-30).
    for (const profile of ["production", "staging"]) {
      vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", profile);
      const { buildMobileSentryOptions, TEST_LAB_SENTRY_ENVIRONMENT } =
        await loadOptions();
      expect(TEST_LAB_SENTRY_ENVIRONMENT).toBe("test-lab");
      expect(buildMobileSentryOptions(DSN, { testLab: true }).environment).toBe(
        "test-lab",
      );
      expect(
        buildMobileSentryOptions(DSN, { testLab: false }).environment,
      ).toBe(profile);
    }
  });

  it("gives a Test Lab event issues of its own, so it can't reopen a member's (#3749)", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "production");
    const { buildMobileSentryOptions } = await loadOptions();
    const robot = buildMobileSentryOptions(DSN, { testLab: true });
    const member = buildMobileSentryOptions(DSN);
    const auth = {
      type: undefined,
      fingerprint: ["signed-out-auth", "magic_link_send", "server"],
    };
    const send = (o: typeof robot, e: object) =>
      o.beforeSend!(e as never, {}) as { fingerprint?: string[] } | null;
    expect(send(robot, auth)?.fingerprint).toEqual([
      "test-lab",
      "signed-out-auth",
      "magic_link_send",
      "server",
    ]);
    expect(send(robot, { type: undefined })?.fingerprint).toEqual([
      "test-lab",
      "{{ default }}",
    ]);
    expect(send(member, auth)?.fingerprint).toEqual(auth.fingerprint);
    expect(send(member, { type: undefined })?.fingerprint).toBeUndefined();
  });

  it("files Apple's review iPhones under app-review, from their DEVELOPMENT kernel (FRAPP-MOBILE-20)", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    const { buildMobileSentryOptions, APP_REVIEW_SENTRY_ENVIRONMENT } =
      await loadOptions();
    expect(APP_REVIEW_SENTRY_ENVIRONMENT).toBe("app-review");
    const options = buildMobileSentryOptions(DSN);
    const send = (e: object) =>
      options.beforeSend!(e as never, {}) as {
        environment?: string;
        fingerprint?: string[];
      } | null;
    const withKernel = (kernel_version: string) => ({
      type: undefined,
      environment: "staging",
      fingerprint: [
        "signed-out-auth",
        "oauth_start",
        "native_sheet_failed",
        "apple",
      ],
      contexts: { os: { name: "iOS", kernel_version } },
    });
    // The kernels these events carried, read 2026-12-10.
    const review = send(
      withKernel(
        "Darwin Kernel Version 27.2.0: Tue Oct 13 21:28:07 PDT 2026; root:xnu_development-13432.42.3~28/DEVELOPMENT_ARM64_T8140",
      ),
    );
    expect(review?.environment).toBe("app-review");
    expect(review?.fingerprint).toEqual([
      "app-review",
      "signed-out-auth",
      "oauth_start",
      "native_sheet_failed",
      "apple",
    ]);
    const member = send(
      withKernel(
        "Darwin Kernel Version 25.5.0: Thu Apr 23 20:39:55 PDT 2026; root:xnu-12377.122.4~1/RELEASE_ARM64_T8140",
      ),
    );
    expect(member?.environment).toBe("staging");
    expect(member?.fingerprint?.[0]).toBe("signed-out-auth");
  });

  it("leaves an event without a kernel where it was", async () => {
    vi.stubEnv("EXPO_PUBLIC_SENTRY_ENVIRONMENT", "production");
    const { buildMobileSentryOptions } = await loadOptions();
    const out = buildMobileSentryOptions(DSN).beforeSend!(
      { type: undefined, environment: "production", contexts: {} } as never,
      {},
    ) as { environment?: string; fingerprint?: string[] } | null;
    expect(out?.environment).toBe("production");
    expect(out?.fingerprint).toBeUndefined();
  });
});

describe("shipped options", () => {
  it("never enables sendDefaultPii", async () => {
    const { buildMobileSentryOptions } = await loadOptions();
    expect(buildMobileSentryOptions(DSN).sendDefaultPii).toBe(false);
  });

  it("pins the SDK rule that makes an absent replay rate matter (#3110)", () => {
    // `getDefaultIntegrations` adds `mobileReplayIntegration` when either rate
    // is a number, whatever its value. Read from the installed SDK, so a bump
    // that changes the test fails here and the omission above gets re-checked.
    const require = createRequire(import.meta.url);
    const sdk = dirname(require.resolve("@sentry/react-native/package.json"));
    const defaults = readFileSync(
      join(sdk, "dist", "js", "integrations", "default.js"),
      "utf8",
    );
    expect(defaults).toMatch(
      /typeof options\.replaysOnErrorSampleRate === 'number' \|\| typeof options\.replaysSessionSampleRate === 'number'/,
    );
    expect(defaults).toMatch(
      /integrations\.push\(mobileReplayIntegration\(\)\)/,
    );
  });

  it("does not send Sentry Replay or a lowered error sample rate", async () => {
    const { buildMobileSentryOptions } = await loadOptions();
    const options = buildMobileSentryOptions(DSN);
    // Absent, not 0: the SDK installs its replay integration whenever either
    // rate is a number (#3110; pinned against the SDK below).
    expect(options).not.toHaveProperty("replaysSessionSampleRate");
    expect(options).not.toHaveProperty("replaysOnErrorSampleRate");
    expect(options.sampleRate).toBeUndefined();
    expect(options.tracePropagationTargets).toEqual(
      expect.arrayContaining([
        "http://localhost:3001",
        "https://api-staging.frapp.live",
        "https://api.frapp.live",
      ]),
    );
    expect(JSON.stringify(options)).not.toMatch(/mobileReplayIntegration/);
  });

  it("sets release/dist from extras and git SHA only as metadata", async () => {
    const gitSha = "deadbeefcafebabe0123456789abcdef01234567";
    const { buildMobileSentryOptions } = await loadOptions();
    const options = buildMobileSentryOptions(DSN, {
      release: "live.frapp.mobile@1.0.0+12",
      dist: "12",
      gitSha,
    });
    expect(options.release).toBe("live.frapp.mobile@1.0.0+12");
    expect(options.dist).toBe("12");
    expect(options.release).not.toBe(gitSha);
    expect(options.dist).not.toBe(gitSha);
    expect(
      (options.initialScope as { tags?: { git_sha?: string } } | undefined)
        ?.tags?.git_sha,
    ).toBe(gitSha);
  });

  it("omits release when extras are missing rather than inventing a git SHA", async () => {
    const { buildMobileSentryOptions } = await loadOptions();
    const options = buildMobileSentryOptions(DSN);
    expect(options.release).toBeUndefined();
    expect(options.dist).toBeUndefined();
  });

  it("carries a finite sample rate, so tracing cannot be enabled by NaN", async () => {
    // #904: a malformed rate parses to NaN, which the SDK treats as enabled.
    // Mobile hardcodes the value, so this asserts the property that choice buys.
    // Every trace during the beta; back to 0.1 before a second chapter.
    const { buildMobileSentryOptions } = await loadOptions();
    const rate = buildMobileSentryOptions(DSN).tracesSampleRate;
    expect(Number.isFinite(rate)).toBe(true);
    expect(rate).toBe(1);
  });

  it("wires BOTH scrubbing hooks", async () => {
    // Setting only one leaves the other event class shipping unscrubbed — the
    // gap #896 closed on the API.
    const { buildMobileSentryOptions } = await loadOptions();
    const options = buildMobileSentryOptions(DSN);
    expect(typeof options.beforeSend).toBe("function");
    expect(typeof options.beforeSendTransaction).toBe("function");
  });

  it("turns off the iOS SDK's breadcrumb data no JS hook can reach (#3104)", async () => {
    // sentry-cocoa's own `http` crumb keeps a search's query as `http.query`,
    // and its `touch` crumb names a control by its `testID`. Neither passes
    // `beforeBreadcrumb`, so the native SDK must not record them at all.
    const { buildMobileSentryOptions } = await loadOptions();
    const options = buildMobileSentryOptions(DSN);
    expect(options.enableNetworkBreadcrumbs).toBe(false);
    expect(options.reportAccessibilityIdentifier).toBe(false);
  });

  it("runs the native SDK versions whose breadcrumbs were last read (#3342)", () => {
    // The two options above, and the list of what the native SDKs still
    // record, come from reading these exact versions' breadcrumb sources
    // (sentry-cocoa 9.37.0 from its release notes only, until #7893), and
    // the React Native bridge's own native code at this exact version. Any
    // `@sentry/react-native` bump can add a crumb no JS hook sees, or stop
    // passing those options to native init, so even a patch fails here. When
    // it does, diff the bridge's ios/ and android/ code between the old
    // version and the new one, and each native SDK's crumb sources if a pin
    // moved; update spec/behavior/observability.md § "Mobile turns off native
    // breadcrumb data no JS hook can reach"; then move these.
    const require = createRequire(import.meta.url);
    const sdk = dirname(require.resolve("@sentry/react-native/package.json"));
    const { version } = JSON.parse(
      readFileSync(join(sdk, "package.json"), "utf8"),
    ) as { version: string };
    expect(version).toBe("8.39.0");
    const podspec = readFileSync(join(sdk, "RNSentry.podspec"), "utf8");
    const gradle = readFileSync(join(sdk, "android", "build.gradle"), "utf8");
    expect(podspec.match(/sentry_cocoa_version = '([^']+)'/)?.[1]).toBe(
      "9.37.0",
    );
    expect(gradle.match(/def sentryAndroidVersion = '([^']+)'/)?.[1]).toBe(
      "8.67.0",
    );
  });

  it("scrubs a member email out of an error event", async () => {
    const { buildMobileSentryOptions } = await loadOptions();
    const beforeSend = buildMobileSentryOptions(DSN).beforeSend!;

    const scrubbed = beforeSend(
      {
        exception: {
          values: [
            { type: "Error", value: `invite failed for ${MEMBER_EMAIL}` },
          ],
        },
      } as never,
      {} as never,
    );

    expect(JSON.stringify(scrubbed)).not.toContain(MEMBER_EMAIL);
  });

  it("redacts identifiers rather than hashing them, because the bundle has no salt", async () => {
    const { buildMobileSentryOptions } = await loadOptions();
    const beforeSend = buildMobileSentryOptions(DSN).beforeSend!;

    const scrubbed = beforeSend(
      { message: `chapter ${USER_UUID} failed` } as never,
      {} as never,
    );

    const json = JSON.stringify(scrubbed);
    expect(json).not.toContain(USER_UUID);
    expect(json).toContain("[redacted:id]");
    // `[id:<hmac>]` would mean a salt reached the bundle.
    expect(json).not.toContain("[id:");
  });

  it("keeps spans on a transaction rather than emptying the trace", async () => {
    const { buildMobileSentryOptions } = await loadOptions();
    const beforeSendTransaction =
      buildMobileSentryOptions(DSN).beforeSendTransaction!;

    const scrubbed = beforeSendTransaction(
      {
        transaction: "/chat",
        spans: [
          {
            span_id: "abc",
            description: `GET /v1/members?email=${MEMBER_EMAIL}`,
            data: { "http.request.method": "GET" },
          },
        ],
      } as never,
      {} as never,
    ) as { spans?: unknown[] } | null;

    expect(scrubbed?.spans).toHaveLength(1);
    expect(JSON.stringify(scrubbed)).not.toContain(MEMBER_EMAIL);
  });
});

describe("no salt reaches the bundle", () => {
  it("reads no salt-shaped environment variable anywhere under lib/sentry", async () => {
    // The salt is API-only (`ENV_REFERENCE.md`). A mobile module reading it
    // would mean it had to be present at build time, and Expo would inline it
    // into the shipped bundle — the one outcome this design forbids. Guarded at
    // the source because it is the cheap half; the bundle grep (AC #4) is the
    // other.
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join, dirname } = await import("node:path");
    const { fileURLToPath } = await import("node:url");

    const dir = dirname(fileURLToPath(import.meta.url));
    // Excluding specs: this file names the forbidden strings in its own
    // assertions, so including it would make the test fail on itself.
    const sources = readdirSync(dir).filter(
      (f) => f.endsWith(".ts") && !f.endsWith(".spec.ts"),
    );
    expect(sources.length).toBeGreaterThan(0);

    for (const file of sources) {
      const source = readFileSync(join(dir, file), "utf8");
      expect(source).not.toContain("process.env.ANALYTICS_HMAC_SALT");
      expect(source).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    }
  });
});
