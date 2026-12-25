import { describe, expect, it, vi } from "vitest";

// A phone that kept Crisp (`keepShape`) opens again: the styles every
// component is built from read it as they load.
vi.mock("expo-secure-store", () => ({
  getItem: (key: string) => (key === "frapp_shape" ? "crisp" : null),
}));

describe("the phone's theme on a phone that kept a density", () => {
  it("is built with the one it kept", async () => {
    const { SHAPE_IN_FORCE } = await import("./density");
    const { size } = await import("./index");
    expect(SHAPE_IN_FORCE).toBe("crisp");
    expect(size.screenInset).toBe(10);
  });
});
