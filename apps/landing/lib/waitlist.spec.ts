import { WAITLIST_DETAILS_INVALID_CODE } from "@repo/validation";
import { describe, expect, it, vi } from "vitest";
import { SITE_VERSION } from "./site";
import { joinWaitlist, saveWaitlistDetails, waitlistApiUrl } from "./waitlist";

const reply = (status: number, body?: unknown) =>
  vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));

describe("waitlistApiUrl", () => {
  it("uses the configured API origin without a trailing slash", () => {
    expect(waitlistApiUrl("https://api.frapp.live/")).toBe("https://api.frapp.live");
    // The deployed value is Infisical's ${API_URL}, which carries /v1.
    expect(waitlistApiUrl("https://api.frapp.live/v1")).toBe("https://api.frapp.live");
    expect(waitlistApiUrl("https://api.frapp.live/v1/")).toBe("https://api.frapp.live");
  });

  it("falls back to the local API when nothing is set", () => {
    expect(waitlistApiUrl(undefined)).toBe("http://localhost:3001");
    expect(waitlistApiUrl("  ")).toBe("http://localhost:3001");
  });
});

describe("joinWaitlist", () => {
  it("sends the trimmed email and the site version, and returns the token", async () => {
    const fetchImpl = reply(201, { token: "t-1" });
    expect(await joinWaitlist("  a@b.co ", fetchImpl)).toEqual({ ok: true, token: "t-1" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/waitlist$/);
    expect(JSON.parse(init.body as string)).toEqual({ email: "a@b.co", siteVersion: SITE_VERSION });
  });

  it.each([
    [400, "invalid"],
    [429, "busy"],
    [500, "failed"],
  ] as const)("reads a %i as %s", async (status, reason) => {
    expect(await joinWaitlist("a@b.co", reply(status))).toEqual({ ok: false, reason });
  });

  it("treats a missing token or a network error as a failure, never a throw", async () => {
    expect(await joinWaitlist("a@b.co", reply(201, {}))).toEqual({ ok: false, reason: "failed" });
    const down = vi.fn(async () => {
      throw new TypeError("offline");
    });
    expect(await joinWaitlist("a@b.co", down)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("saveWaitlistDetails", () => {
  it("leaves blank fields out, so a later visit never clears an earlier save", async () => {
    const fetchImpl = reply(204);
    expect(await saveWaitlistDetails("t-1", { school: " RPI ", organization: "  " }, fetchImpl)).toBe(
      "saved",
    );
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ token: "t-1", school: "RPI" });
  });

  it("reads only the token code as expired; any other 400 is a failure", async () => {
    expect(
      await saveWaitlistDetails("t", { school: "a", organization: "" }, reply(400, { code: WAITLIST_DETAILS_INVALID_CODE })),
    ).toBe("expired");
    expect(
      await saveWaitlistDetails("t", { school: "a", organization: "" }, reply(400, { code: "validation" })),
    ).toBe("failed");
    expect(await saveWaitlistDetails("t", { school: "a", organization: "" }, reply(500))).toBe("failed");
  });
});
