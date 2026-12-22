import { describe, expect, it } from "vitest";
import { VIDEO_EMBED_PROVIDERS, videoEmbedOrigin } from "@repo/validation";
import nextConfig from "../next.config.js";
import {
  CONTENT_SECURITY_POLICY,
  VIDEO_PLAYER_ORIGINS,
} from "./content-security-policy.js";

// #6410: the web app frames the three video players, Stripe and Google's
// Drive Picker, nothing else.
describe("Content-Security-Policy", () => {
  it("frames exactly the players chat's video cards build", () => {
    expect([...VIDEO_PLAYER_ORIGINS]).toEqual(
      VIDEO_EMBED_PROVIDERS.map(videoEmbedOrigin),
    );
  });

  it("is frame-src only, with no wildcard beyond Stripe's own", () => {
    // Every third-party frame the app allows: the players, Stripe.js (no
    // consumer since #7928; #7930 drops it), and the Drive folder picker
    // (google-drive-picker.ts).
    expect(CONTENT_SECURITY_POLICY).toBe(
      "frame-src 'self' https://www.youtube-nocookie.com https://www.instagram.com https://www.tiktok.com https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://docs.google.com",
    );
  });

  it("is sent on every path", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const csp = rules
      .filter((rule) => rule.source === "/:path*")
      .flatMap((rule) => rule.headers)
      .filter((header) => header.key === "Content-Security-Policy");
    // One rule per ring's build (`answeredHere`), with the same policy.
    expect(new Set(csp.map((header) => header.value))).toEqual(
      new Set([CONTENT_SECURITY_POLICY]),
    );
  });
});
