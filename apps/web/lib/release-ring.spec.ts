import { describe, expect, it } from "vitest";
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination";
import nextConfig from "../next.config.js";
import {
  APP_HOST,
  BETA_HOST,
  betaRingRewrites,
  isHandedToBeta,
  memberUrl,
} from "./release-ring.js";

type HasRequest = Parameters<typeof matchHas>[0];

/** Whether Next's own matcher applies the rewrite's conditions. */
function applies(
  rule: { has?: unknown; missing?: unknown },
  host: string,
  cookies: Record<string, string>,
): boolean {
  const request = { headers: { host }, cookies } as unknown as HasRequest;
  const { has, missing } = rule as Record<
    string,
    Parameters<typeof matchHas>[2]
  >;
  return matchHas(request, {}, has, missing) !== false;
}

function matches(host: string, cookies: Record<string, string>): boolean {
  return applies(betaRingRewrites()[0]!, host, cookies);
}

describe("the beta ring's web build (#7339)", () => {
  it("goes before the app's own files, so a beta page never loads a released script", async () => {
    const rewrites = await nextConfig.rewrites?.();
    expect(rewrites).toMatchObject({ beforeFiles: betaRingRewrites() });
    expect(betaRingRewrites()).toHaveLength(1);
    expect(betaRingRewrites()[0]).toMatchObject({
      source: "/:path*",
      destination: "https://beta.app.frapp.live/:path*",
    });
  });

  it("answers only a beta browser at the members' address, and the proxy agrees", () => {
    const cases: [string, Record<string, string>, boolean][] = [
      [APP_HOST, { frapp_ring: "beta" }, true],
      [APP_HOST, {}, false],
      [APP_HOST, { frapp_ring: "stable" }, false],
      [APP_HOST, { frapp_ring: "betamax" }, false],
      // The build that answers must not hand the request on again.
      [BETA_HOST, { frapp_ring: "beta" }, false],
      ["app.staging.frapp.live", { frapp_ring: "beta" }, false],
      ["localhost", { frapp_ring: "beta" }, false],
    ];
    for (const [host, cookies, expected] of cases) {
      expect(matches(host, cookies), host).toBe(expected);
      expect(isHandedToBeta(host, cookies.frapp_ring), host).toBe(expected);
    }
  });

  it("leaves a beta browser's redirects and headers to the build that answers it", async () => {
    const beta = { frapp_ring: "beta" };
    const redirects = (await nextConfig.redirects!()).filter(
      ({ source }) => source === "/x",
    );
    const headers = (await nextConfig.headers!()).filter((rule) =>
      rule.headers.some(({ key }) => key === "Content-Security-Policy"),
    );
    for (const rules of [redirects, headers]) {
      const answered = (host: string, cookies: Record<string, string>) =>
        rules.some((rule) => applies(rule, host, cookies));
      expect(answered(APP_HOST, {})).toBe(true);
      expect(answered(APP_HOST, beta)).toBe(false);
      expect(answered(BETA_HOST, beta)).toBe(true);
      expect(answered("app.staging.frapp.live", {})).toBe(true);
      expect(answered("localhost", {})).toBe(true);
    }
  });

  it("puts a beta build's redirects back on the members' address, and touches no other", () => {
    expect(memberUrl("https://beta.app.frapp.live/join?token=a#b").href).toBe(
      "https://app.frapp.live/join?token=a#b",
    );
    for (const other of [
      "https://app.frapp.live/chat",
      "http://localhost:3000/chat",
    ]) {
      expect(memberUrl(other).href).toBe(other);
    }
  });
});
