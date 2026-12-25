import { describe, expect, it } from "vitest";
import {
  isCouncilSchoolAddress,
  SCHOOL_PIECES,
  SCHOOL_PIECES_START,
  schoolPageFor,
  schoolPieceGroups,
  schoolPieces,
  schoolPiecesLine,
  schoolPiecesSentence,
  toggleSchoolPiece,
  type SchoolPage,
} from "./council-school";

const LAMBDA = { name: "Lambda Mu", mark_text: null };
const PAGE: SchoolPage = {
  council_id: "council",
  council_name: "Interfraternity Council",
  council_mark_text: null,
  term: "Spring 2027",
  shared_by: "Jordan",
  pieces: [...SCHOOL_PIECES],
  numbers: { signed_up: 1, joined: 1 },
  chapters: [{ id: "lambda", ...LAMBDA, interested: 1, joined: 1 }],
  candidates: [
    {
      id: "one",
      first_name: "Tyler",
      last_name: "Nguyen",
      preferred_name: null,
      class_year: 2030,
      registered_at: "2027-01-12T15:00:00Z",
      school_email: "tyler@northfield.edu",
      phone: "+15185550100",
      has_phone: true,
      joined: [LAMBDA],
      forms: [{ chapter: null, filled_at: "2027-01-12T15:00:00Z" }],
      picked: [LAMBDA],
    },
  ],
  officers: [{ name: "Jordan", title: "President" }],
};

describe("schoolPieces", () => {
  it("keeps its own order and drops a column whose names aren't shared", () => {
    expect(schoolPieces(["officers", "phones", "numbers", "numbers"])).toEqual([
      "numbers",
      "officers",
    ]);
  });
  it("ticks the names with a column, and clears the columns with the names", () => {
    const on = toggleSchoolPiece(["numbers"], "phones", true);
    expect(on).toEqual(["numbers", "names", "phones"]);
    expect(toggleSchoolPiece(on, "names", false)).toEqual(["numbers"]);
  });
  it("never shares the chapters' numbers without saying the chapters are shared", () => {
    const on = toggleSchoolPiece([], "chapter_numbers", true);
    expect(on).toEqual(["chapter_numbers", "chapters"]);
    expect(toggleSchoolPiece(on, "chapters", false)).toEqual([]);
    expect(schoolPageFor(PAGE, ["chapter_numbers"]).chapters).toBeNull();
  });
  it("says what is shared", () => {
    expect(schoolPiecesLine(SCHOOL_PIECES_START)).toBe("Numbers, chapters");
    expect(schoolPiecesLine(["names", "numbers", "joined"])).toBe(
      "Numbers, names, who joined",
    );
    expect(schoolPiecesSentence(["names", "numbers", "joined"])).toBe(
      "You can see numbers, names and who joined.",
    );
    expect(schoolPiecesSentence(["numbers"])).toBe("You can see numbers.");
  });
});

describe("schoolPieceGroups", () => {
  it("has a tick for every piece, and marks the columns of a list", () => {
    const groups = schoolPieceGroups(true);
    expect(groups.map((group) => group.title)).toEqual([
      "Recruitment",
      "Council",
    ]);
    const ticks = groups.flatMap((group) => group.pieces);
    expect(ticks.map((tick) => tick.piece).sort()).toEqual(
      [...SCHOOL_PIECES].sort(),
    );
    expect(
      ticks.filter((tick) => tick.column).map((tick) => tick.piece),
    ).toEqual(["emails", "phones", "joined", "picks", "chapter_numbers"]);
  });
  it("leaves recruitment out for a council that doesn't run it", () => {
    expect(
      schoolPieceGroups(false).map((group) => [
        group.title,
        group.pieces.map((tick) => tick.piece),
      ]),
    ).toEqual([["Council", ["chapters", "officers"]]]);
  });
});

describe("schoolPageFor", () => {
  it("holds nothing about a person when only numbers are shared", () => {
    const page = schoolPageFor(PAGE, ["numbers"]);
    expect(page.numbers).toEqual({ signed_up: 1, joined: 1 });
    expect(page).toMatchObject({
      chapters: null,
      candidates: null,
      officers: null,
    });
    expect(JSON.stringify(page)).not.toContain("Nguyen");
  });
  it("shares names with none of the columns that weren't ticked", () => {
    const [person] = schoolPageFor(PAGE, ["names"]).candidates!;
    expect(person).toMatchObject({
      last_name: "Nguyen",
      school_email: null,
      phone: null,
      has_phone: null,
      joined: null,
      forms: null,
      picked: null,
    });
  });
  it.each([
    ["emails", "school_email"],
    ["phones", "phone"],
    ["joined", "joined"],
    ["picks", "forms"],
    ["picks", "picked"],
  ] as const)("shares %s only when ticked", (piece, field) => {
    const [person] = schoolPageFor(PAGE, ["names", piece]).candidates!;
    expect(person![field]).toEqual(PAGE.candidates![0]![field]);
  });
  it("lists the chapters without their numbers", () => {
    expect(schoolPageFor(PAGE, ["chapters"]).chapters).toEqual([
      { id: "lambda", ...LAMBDA, interested: null, joined: null },
    ]);
  });
});

describe("isCouncilSchoolAddress", () => {
  const domains = ["northfield.edu"];
  it("takes an address at the school, however it was typed", () => {
    expect(isCouncilSchoolAddress(" Dana@Northfield.edu ", domains)).toBe(true);
    expect(isCouncilSchoolAddress("dana@staff.northfield.edu", domains)).toBe(
      true,
    );
  });
  it("refuses any other, and one that only looks like the school's", () => {
    for (const typed of [
      "",
      "dana",
      "dana@gmail.com",
      "dana@notnorthfield.edu",
      "dana@northfield.edu.example.com",
    ]) {
      expect(isCouncilSchoolAddress(typed, domains)).toBe(false);
    }
  });
});
