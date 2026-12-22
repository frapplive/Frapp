// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fetchInvitePreview = vi.fn();
vi.mock("@/frapp/onboarding/join/invite-preview", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/frapp/onboarding/join/invite-preview")
  >()),
  fetchInvitePreview: (...args: unknown[]) => fetchInvitePreview(...args),
}));

const { GET } = await import("./route");

const request = (query: string) =>
  new NextRequest(`https://app.frapp.test/join-card${query}`);

beforeEach(() => {
  fetchInvitePreview.mockReset();
});

describe("GET /join-card", () => {
  it("draws a live link's picture, cached for an hour at most, so a revoked link stops showing it", async () => {
    fetchInvitePreview.mockResolvedValue({
      chapterName: "Northfield",
      mark: "N",
      sharer: "Marcus H.",
      accent: "#8b8cf6",
      live: true,
      house: { home: 30, total: 47, yours: "seat" },
    });
    const response = await GET(request("?token=tok-1"));
    expect(fetchInvitePreview).toHaveBeenCalledWith("tok-1");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("s-maxage=3600");
    expect(response.headers.get("cache-control")).not.toContain(
      "stale-while-revalidate",
    );
    const body = new Uint8Array(await response.arrayBuffer());
    // A PNG's signature.
    expect(Array.from(body.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  }, 30_000);

  it("still draws a picture for a bad token, cached briefly", async () => {
    fetchInvitePreview.mockResolvedValue(null);
    const response = await GET(request("?token=nope"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("s-maxage=300");
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
  }, 30_000);

  it("draws the plain picture with no token, without asking the API", async () => {
    const response = await GET(request(""));
    expect(response.status).toBe(200);
    expect(fetchInvitePreview).not.toHaveBeenCalled();
  }, 30_000);
});
