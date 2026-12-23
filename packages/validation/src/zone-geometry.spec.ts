import { describe, expect, it } from "vitest";
import { distanceMeters } from "./zone-geometry";

describe("distanceMeters", () => {
  const from = { lat: 42.73, lng: -73.68 };

  it("is zero for one place and the same both ways", () => {
    const to = { lat: 42.74, lng: -73.69 };
    expect(distanceMeters(from, from)).toBe(0);
    expect(distanceMeters(from, to)).toBeCloseTo(distanceMeters(to, from), 6);
  });

  it("measures a hundredth of a degree north as about 1,112 m", () => {
    expect(
      distanceMeters(from, { lat: from.lat + 0.01, lng: from.lng }),
    ).toBeCloseTo(1111.95, 0);
  });
});
