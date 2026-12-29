import { describe, expect, it } from "vitest";
import { councilChaptersTile } from "./council-tiles";
import type { CouncilChapterRow } from "./use-council-chapters";

const row = (name: string, university: string, status = "accepted") =>
  ({
    id: name,
    link: { status, proposed_by_side: "council" },
    chapter: {
      id: name,
      name,
      university,
      mark_text: null,
      color: "#3e7bd6",
    },
  }) as unknown as CouncilChapterRow;

/** The wide tile on a council's page that opens Chapters (#9148). */
describe("a council's Chapters tile", () => {
  it("counts the chapters in, at the council's school", () => {
    const tile = councilChaptersTile(
      [
        row("Delta Nu Rho", "Westminster College"),
        row("Psi Theta Nu", "Westminster College "),
        row("Alpha Theta Rho", "Westminster College", "proposed"),
      ],
      "Westminster College",
    );
    expect(tile.line).toBe("2 at Westminster College");
    expect(tile.chapters.map(({ name }) => name)).toEqual([
      "Delta Nu Rho",
      "Psi Theta Nu",
    ]);
  });

  it("names no school while it isn't known", () => {
    const rows = ["Delta Nu Rho", "Psi Theta Nu"].map((name) => row(name, ""));
    expect(councilChaptersTile(rows, null).line).toBe("2 chapters");
  });

  it("is empty once it is known to be, and says nothing before", () => {
    expect(councilChaptersTile([], null)).toMatchObject({ empty: true });
    expect(councilChaptersTile(undefined, null)).toMatchObject({
      empty: false,
      line: undefined,
    });
  });
});
