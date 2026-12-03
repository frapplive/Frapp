import { describe, expect, it } from "vitest";
import { tellLineAsksToAct, tellLineGuess } from "./minutes-tell";

describe("tellLineGuess", () => {
  it("reads a line that only tells a member something", () => {
    expect(
      tellLineGuess(
        "Inform Ryan Ellis that the chapter will raise $1,000 in the spring",
      ),
    ).toEqual({
      to: "Ryan Ellis",
      message: "The chapter will raise $1,000 in the spring.",
    });
    expect(tellLineGuess("Let Owen know the bus is booked.")).toEqual({
      to: "Owen",
      message: "The bus is booked.",
    });
  });

  it("reads a group or a channel the line names", () => {
    expect(
      tellLineGuess("Tell the brotherhood committee the retreat moved"),
    ).toEqual({
      to: "the brotherhood committee",
      message: "The retreat moved.",
    });
    expect(tellLineGuess("Notify #brotherhood that practice is off")).toEqual({
      to: "#brotherhood",
      message: "Practice is off.",
    });
  });

  it("leaves a line that needs a person as a task", () => {
    expect(tellLineGuess("Tell Owen to book the bus")).toBeNull();
    expect(tellLineGuess("Tell Sam about the new dues")).toBeNull();
    expect(tellLineGuess("Ask Ryan Ellis whether the hall is free")).toBeNull();
    expect(tellLineGuess("Update the website")).toBeNull();
    expect(tellLineGuess("Remind Owen to pay dues")).toBeNull();
  });

  it('ends the name at a known name or at "that", never inside the news', () => {
    expect(
      tellLineGuess("Tell Ryan Ellis Saturday's retreat is cancelled", [
        "Ryan Ellis",
        "Owen Price",
      ]),
    ).toEqual({
      to: "Ryan Ellis",
      message: "Saturday's retreat is cancelled.",
    });
    expect(
      tellLineGuess("Tell Ryan Ellis that IFC approved the budget"),
    ).toEqual({ to: "Ryan Ellis", message: "IFC approved the budget." });
    expect(
      tellLineGuess("Let Ryan Ellis know IFC approved it", ["Ryan Ellis"]),
    ).toEqual({ to: "Ryan Ellis", message: "IFC approved it." });
  });
});

describe("tellLineAsksToAct", () => {
  it("is true for a line that asks someone to do something", () => {
    expect(tellLineAsksToAct("Ask Ryan Ellis whether the hall is free")).toBe(
      true,
    );
    expect(tellLineAsksToAct("Tell Owen Price to book the bus")).toBe(true);
    expect(tellLineAsksToAct("Tell Sam about the dues")).toBe(true);
    expect(tellLineAsksToAct("Tell Ryan Ellis the retreat moved")).toBe(false);
    expect(tellLineAsksToAct("Tell Ryan the retreat moved to Saturday")).toBe(
      false,
    );
  });
});
