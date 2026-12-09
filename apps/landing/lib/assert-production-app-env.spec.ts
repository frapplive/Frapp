import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PRODUCTION_API_ORIGIN as SHARED_PRODUCTION_API_ORIGIN,
  PRODUCTION_APP_ORIGIN as SHARED_PRODUCTION_APP_ORIGIN,
} from "@repo/validation";
import { describe, expect, it } from "vitest";
import {
  PRODUCTION_API_ORIGIN,
  PRODUCTION_APP_ORIGIN,
  assertProductionLandingAppEnv,
} from "./assert-production-app-env.js";

/** The production API origin, so the app-URL cases test only the app URL. */
const apiUrl = "https://api.frapp.live";

const here = dirname(fileURLToPath(import.meta.url));

describe("assert-production-app-env constants", () => {
  it("match @repo/validation so next.config.js cannot drift from the shared fence", () => {
    expect(PRODUCTION_APP_ORIGIN).toBe(SHARED_PRODUCTION_APP_ORIGIN);
    expect(PRODUCTION_API_ORIGIN).toBe(SHARED_PRODUCTION_API_ORIGIN);
  });

  it("is wired from next.config.js so a production Vercel build cannot skip it", () => {
    const config = readFileSync(join(here, "../next.config.js"), "utf8");
    expect(config).toMatch(/assertProductionLandingAppEnv/);
  });
});

describe("assertProductionLandingAppEnv", () => {
  it("skips when VERCEL_ENV is unset, preview, or development", () => {
    expect(() =>
      assertProductionLandingAppEnv({
        appUrl: "https://app.staging.frapp.live",
      }),
    ).not.toThrow();
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "preview",
        appUrl: "https://app.staging.frapp.live",
      }),
    ).not.toThrow();
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "development",
        appUrl: "http://localhost:3000",
      }),
    ).not.toThrow();
  });

  it("allows unset so request-time fallback still applies", () => {
    expect(() =>
      assertProductionLandingAppEnv({ vercelEnv: "production", apiUrl }),
    ).not.toThrow();
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl,
        appUrl: undefined,
      }),
    ).not.toThrow();
  });

  it("allows the production origin, ignoring a trailing slash", () => {
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl,
        appUrl: `${PRODUCTION_APP_ORIGIN}/`,
      }),
    ).not.toThrow();
  });

  it("refuses empty, staging, and localhost without echoing a token", () => {
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl,
        appUrl: "",
      }),
    ).toThrow(/NEXT_PUBLIC_APP_URL[\s\S]*empty/);
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl,
        appUrl: "https://app.staging.frapp.live",
      }),
    ).toThrow(/app\.staging\.frapp\.live/);
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl,
        appUrl: "http://localhost:3000",
      }),
    ).toThrow(/localhost/);
    try {
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl,
        appUrl: "https://app.staging.frapp.live/join?token=secret-invite",
      });
      throw new Error("expected refuse");
    } catch (error) {
      expect(String(error)).not.toContain("secret-invite");
    }
  });
});

describe("assertProductionLandingAppEnv, API URL", () => {
  it("refuses an unset, staging or localhost API in production", () => {
    expect(() =>
      assertProductionLandingAppEnv({ vercelEnv: "production" }),
    ).toThrow(/NEXT_PUBLIC_API_URL[\s\S]*empty/);
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl: "https://api-staging.frapp.live",
      }),
    ).toThrow(/api-staging\.frapp\.live/);
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl: "http://localhost:3001",
      }),
    ).toThrow(/localhost/);
  });

  it("allows the production API, and anything outside production", () => {
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "production",
        apiUrl: `${PRODUCTION_API_ORIGIN}/`,
      }),
    ).not.toThrow();
    expect(() =>
      assertProductionLandingAppEnv({
        vercelEnv: "preview",
        apiUrl: "https://api-staging.frapp.live",
      }),
    ).not.toThrow();
  });
});
