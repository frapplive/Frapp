import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/frapp/gallery/gallery", () => ({ Gallery: () => null }));

import NewFrappGalleryPage from "./page";

/** The gallery is a developer's workbench, never a member's page (#8191). */
describe("/gallery", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is not found on every deployment", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => NewFrappGalleryPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("opens on a development build", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(NewFrappGalleryPage()).not.toBeNull();
  });
});
