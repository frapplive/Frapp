import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The link between the native Test Lab reading and Sentry (#3749): without
 * it, both halves pass their own specs while every robot event goes back to
 * `production` or `staging` and pages.
 */

vi.mock("../test-lab", () => ({
  isFirebaseTestLab: vi.fn(() => false),
  testLabProbeTags: vi.fn(() => ({})),
}));

afterEach(() => {
  vi.resetModules();
});

async function extrasWith(testLab: boolean) {
  const lab = await import("../test-lab");
  vi.mocked(lab.isFirebaseTestLab).mockReturnValue(testLab);
  const { readMobileSentryReleaseExtras } = await import("./release.runtime");
  return readMobileSentryReleaseExtras();
}

describe("readMobileSentryReleaseExtras", () => {
  it("passes a Test Lab reading on to the Sentry options", async () => {
    const { buildMobileSentryOptions } = await import("./options");
    const extras = await extrasWith(true);
    expect(extras.testLab).toBe(true);
    expect(
      buildMobileSentryOptions("https://k@o0.ingest.sentry.io/0", extras)
        .environment,
    ).toBe("test-lab");
  });

  it("doesn't mark a member's phone as the robot", async () => {
    const extras = await extrasWith(false);
    expect(extras).not.toHaveProperty("testLab");
  });

  it("adds no probe tags where the probe has none (iOS)", async () => {
    const extras = await extrasWith(false);
    expect(extras).not.toHaveProperty("probeTags");
  });

  it("passes the probe's tags on to the Sentry scope", async () => {
    const lab = await import("../test-lab");
    vi.mocked(lab.testLabProbeTags).mockReturnValue({
      test_lab_is_robot: "false",
      android_abis: "x86_64,x86",
    });
    const { buildMobileSentryOptions } = await import("./options");
    const extras = await extrasWith(false);
    const options = buildMobileSentryOptions(
      "https://k@o0.ingest.sentry.io/0",
      extras,
    );
    expect(
      (options.initialScope as { tags?: Record<string, string> } | undefined)
        ?.tags,
    ).toEqual({ test_lab_is_robot: "false", android_abis: "x86_64,x86" });
  });
});
