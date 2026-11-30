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

  it("takes a title's marks off again, and makes a smaller title the big one", () => {
    expect(toggleTitleLine("# Rush week")).toBe("Rush week");
    expect(toggleTitleLine("intro\n### Agenda")).toBe("intro\n# Agenda");
  });

  it("takes off marks the renderers read as a title though they aren't the plain `# `", () => {
    expect(toggleTitleLine("  # Rush")).toBe("Rush");
    expect(toggleTitleLine("#\tRush")).toBe("Rush");
  });

  it("trades a deeper heading's marks for a title's", () => {
    expect(toggleTitleLine("#### Small")).toBe("# Small");
  });

  it("leaves a channel name alone, since it isn't a title", () => {
    expect(toggleTitleLine("#general")).toBe("# #general");
  });
});
