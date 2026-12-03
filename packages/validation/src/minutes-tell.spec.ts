import { describe, expect, it } from "vitest";
import { tellLineGuess } from "./minutes-tell";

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
});
