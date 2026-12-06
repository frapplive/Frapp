import { describe, expect, it } from "vitest";

import { readText } from "./agent-talk.js";
import { withoutSecrets, withoutSecretText } from "./call-log.js";
import { holdsSecret, withoutSecretShapes } from "./secret-shapes.js";

/**
 * Made-up values in every shape the console knows, put together here so the
 * repository's own secret scan does not take them for real ones.
 */
const of = (start: string, letter: string, length: number) => `${start}${letter.repeat(length)}`;
/** Each with the part that must not be kept, when that is not the whole of it. */
const DASHES = "-".repeat(5);
const SECRETS: readonly (string | [text: string, secret: string])[] = [
  of("ghp_", "a", 36),
  of("gho_", "a", 20),
  of("github_pat_", "b", 30),
  of("sk-ant-", "c", 30),
  of(["sk", "test", "51"].join("_"), "d", 24),
  of(["rk", "live", "51"].join("_"), "e", 24),
  of("whsec_", "f", 32),
  of("xoxb-", "1", 12),
  of("AKIA", "A", 16),
  of("AIzaSy", "g", 33),
  ["st", "1234abcd-12ab-34cd-56ef-1234567890ab", "0a".repeat(16), "1b".repeat(16)].join("."),
  of("sbp_", "0", 40),
  of("sb_secret_", "h", 12),
  of("sntrys_", "i", 24),
  of("phx_", "P", 40),
  [`${DASHES}BEGIN RSA ${"PRIVATE"} KEY${DASHES}\nMIIabcdefg\n${DASHES}END RSA ${"PRIVATE"} KEY${DASHES}`, "MIIabcdefg"],
  `${DASHES}BEGIN ${"PRIVATE"} KEY${DASHES}`,
  `${of("eyJ", "j", 20)}.${of("eyJ", "k", 20)}.sig`,
  [`Authorization: Bearer ${"l".repeat(40)}`, "l".repeat(40)],
  [`${DASHES}BEGIN PGP ${"PRIVATE"} KEY BLOCK${DASHES}\nlQOYabcdefg\n${DASHES}END PGP ${"PRIVATE"} KEY BLOCK${DASHES}`, "lQOYabcdefg"],
  of("sb_secret_", "h-", 12),
  [["client_secret", of("p4ss/w0rd+", "q", 12)].join("="), of("p4ss/w0rd+", "q", 12)],
  [`note_${of("ghp_", "r", 36)}`, of("ghp_", "r", 36)],
  [["postgresql://postgres", "hunter2@db.example.com:5432/postgres"].join(":"), "hunter2"],
  [["STRIPE_SECRET_KEY", of("abc123", "m", 12)].join("="), of("abc123", "m", 12)],
  [["password", `"${of("hunter2", "n", 8)}"`].join(": "), of("hunter2", "n", 8)],
  `aB3${"x".repeat(40)}`,
];
const CASES = SECRETS.map((one) => (typeof one === "string" ? { text: one, secret: one } : { text: one[0], secret: one[1] }));

/** What a person or an agent should be able to write. */
const HARMLESS: readonly string[] = [
  "Read INFISICAL_SERVICE_TOKEN from the environment; the Bearer header is built for you.",
  "Set STRIPE_SECRET_KEY=<the dev value in Infisical> before the run; the token: is read by the API.",
  "It uses bearer authentication, and the password: is asked for once.",
  "commit 0e96d3099f5c8b48161309f017ae64b75d38a2a1 closes #6836, error code 5",
  "See https://github.com/frapplive/Frapp/issues/6852 and src/secret-shapes.ts.",
  "The task ran at st. 12 and the sk-8 unit passed.",
  "Send it as Bearer INFISICAL_SERVICE_TOKEN, read from the environment.",
  ["The local stack is at postgresql://postgres", "postgres@127.0.0.1:54322/postgres."].join(":"),
  "Cache key: node-modules-v24-linux-x64 was stale.",
  "The webhook secret: GITHUB_WEBHOOK_SECRET_V2 lives in Infisical.",
  "Read the sb_secret_key from Infisical.",
];

describe("what a secret looks like", () => {
  it("is known in every shape, and each is taken out of a text whole", () => {
    for (const { text: sample, secret } of CASES) {
      const text = `It worked with ${sample} in place.`;
      expect(holdsSecret(text), secret).toBe(true);
      const left = withoutSecretShapes(text, "[gone]");
      expect(left, secret).toContain("[gone]");
      // Nothing of the value is left: not its last seven characters, wherever the shape began.
      expect(left, secret).not.toContain(secret.slice(-7));
      expect(left.startsWith("It worked with "), secret).toBe(true);
    }
  });

  it("leaves alone what names a secret without holding one", () => {
    for (const text of HARMLESS) {
      expect(holdsSecret(text), text).toBe(false);
      expect(() => readText(text), text).not.toThrow();
      // The log blanks a shorter word after "bearer" than a writer is refused for: it loses nothing by it.
      if (!/bearer \w{8}/i.test(text)) expect(withoutSecretShapes(text, "[gone]"), text).toBe(text);
    }
  });

  it("is one list: what a note refuses, the call log does not keep", () => {
    for (const { text: sample, secret } of CASES) {
      const text = `Here it is: ${sample}`;
      // Notes and messages refuse it (agent-talk.ts), as lessons do (playbook.spec.ts).
      expect(() => readText(text), secret).toThrow(/token or a key/);
      // And the call that was refused is recorded without it, in an argument or deep in an answer.
      expect(withoutSecretText(text), secret).not.toContain(secret.slice(-7));
      const kept = JSON.stringify(withoutSecrets({ arguments: { what_happened: text }, result: [{ text }] }));
      expect(kept, secret).not.toContain(secret.slice(-7));
      expect(kept, secret).toContain("[not recorded]");
    }
  });

  it("finds a key wherever a line starts in an answer, since the log blanks each value before it is made into text", () => {
    const key = of("ghp_", "s", 36);
    const kept = JSON.stringify(withoutSecrets({ result: { body: `first line\n${key}\n\t${key}`, quoted: `"${key}"` } }));
    expect(kept).not.toContain(key.slice(-7));
    expect(kept).toContain("first line");
  });

  it("reads a long text of one repeated shape in a moment", () => {
    for (const piece of ["a+", "eyJ-", "a://", "token_", "bearer "]) {
      const text = piece.repeat(Math.ceil(50_000 / piece.length));
      const began = performance.now();
      holdsSecret(text);
      withoutSecretShapes(text, "[gone]");
      expect(performance.now() - began, piece).toBeLessThan(1_000);
    }
  });
});
