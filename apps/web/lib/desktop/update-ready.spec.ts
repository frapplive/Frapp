import { describe, expect, it } from "vitest";
import { parseReadyVersion } from "./update-ready";

describe("parseReadyVersion", () => {
  it("takes only a plain version from the shell", () => {
    expect(parseReadyVersion("0.1.3120")).toBe("0.1.3120");
    expect(parseReadyVersion(null)).toBeNull();
    expect(parseReadyVersion("0.1.3120<script>")).toBeNull();
    expect(parseReadyVersion(3120)).toBeNull();
  });
});
