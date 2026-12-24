import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  join(process.cwd(), "app/privacy/page.tsx"),
  "utf8",
);

describe("landing privacy copy", () => {
  it("names the companies that handle data for Frapp, and none that no longer does", () => {
    for (const company of [
      "Supabase",
      "Google Cloud",
      "Vercel",
      "Mintlify",
      "Cloudflare",
      "Expo",
      "Resend",
      "Stripe",
      "Sentry",
      "PostHog",
      "Anthropic, Google and AssemblyAI",
      "KLIPY",
    ]) {
      expect(source).toContain(company);
    }
    expect(source).not.toContain("Render");
  });

  it("says what the analytics never record", () => {
    expect(source).toContain(
      "never includes what you type, a picture of your screen, or what's in your messages, documents or photos",
    );
  });

  it("dates AssemblyAI's no-training promise, which doesn't reach recordings sent before it", () => {
    expect(source).toContain(
      "They aren't allowed to train their models on it. For AssemblyAI, that began on December 23, 2026.",
    );
  });

  it("says when the web uses the microphone, in the owner's words (#8011)", () => {
    expect(source).toContain(
      "On the web, the microphone is used only when an officer records a meeting, after they press Record.",
    );
  });

  it("says who reads a suggestion and who sees the name on it, in the owner's words (#8869)", () => {
    expect(source).toContain(
      "Members of other chapters can read the suggestions and comments you post. Your name, there and on your upvotes, shows only to your own chapter and to us.",
    );
  });
});
