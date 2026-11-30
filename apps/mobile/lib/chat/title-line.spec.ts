import { describe, expect, it } from "vitest";
import { toggleTitleLine } from "./title-line";

describe("toggleTitleLine", () => {
  it("starts a title in an empty composer", () => {
    expect(toggleTitleLine("")).toBe("# ");
  });

  it("makes the last line a title and leaves the lines above it", () => {
    expect(toggleTitleLine("Rush week")).toBe("# Rush week");
    expect(toggleTitleLine("hey all\nAgenda")).toBe("hey all\n# Agenda");
  });

  it("takes a title's marks off again, at any of the three sizes", () => {
    expect(toggleTitleLine("# Rush week")).toBe("Rush week");
    expect(toggleTitleLine("intro\n### Agenda")).toBe("intro\nAgenda");
  });

  it("leaves a channel name alone, since it isn't a title", () => {
    expect(toggleTitleLine("#general")).toBe("# #general");
  });
});
