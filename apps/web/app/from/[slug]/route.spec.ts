import { describe, expect, it } from "vitest";
import { GET } from "./route";

const open = (slug: string) =>
  GET(new Request(`https://app.frapp.live/from/${slug}`), {
    params: Promise.resolve({ slug }),
  });

describe("the link that brings a chapter in", () => {
  it("keeps whose link it was and goes on to starting a chapter", async () => {
    const response = await open("Alpha-At-State");
    expect(response.headers.get("location")).toBe(
      "https://app.frapp.live/found",
    );
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("frapp_brought_by=alpha-at-state;");
    expect(cookie).not.toMatch(/httponly/i);
  });

  it("goes on without one for an address no chapter could have", async () => {
    const response = await open("a;b");
    expect(response.headers.get("location")).toBe(
      "https://app.frapp.live/found",
    );
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
