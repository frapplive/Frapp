import { describe, expect, it } from "vitest";
import { SHARED_STOP_LENGTHS } from "./between-chapters";
import { TEAM_REPORT_WORDS as WORDS } from "./team-reports";

describe("the team's reports page", () => {
  it("asks about a stop by name, for each length there is", () => {
    expect(
      SHARED_STOP_LENGTHS.map((length) => [
        WORDS.stop[length],
        WORDS.confirmStop[length]("Jordan").title,
      ]),
    ).toEqual([
      ["Stop for a week", "Stop Jordan for a week?"],
      ["Stop until you undo it", "Stop Jordan until you undo it?"],
    ]);
  });

  it("says where a message was sent", () => {
    const ifc = { council_name: "State IFC", direct: false, group: false };
    const none = {
      council_name: null,
      job: null,
      direct: false,
      group: false,
    };
    expect(WORDS.where("message", { ...ifc, job: "Secretary" })).toBe(
      "Secretaries, State IFC",
    );
    expect(WORDS.where("message", { ...ifc, job: null })).toBe(
      "Announcements, State IFC",
    );
    expect(WORDS.where("message", none)).toBeNull();
    expect(WORDS.where("conversation", { ...none, direct: true })).toBe(
      "A direct conversation",
    );
    expect(WORDS.where("message", { ...none, group: true })).toBe(
      "A group conversation",
    );
    expect(WORDS.where("request", none)).toBe("A request");
    expect(WORDS.where("declines", none)).toBeNull();
  });

  it("says how one was closed", () => {
    expect(WORDS.closedOn("reviewed", "December 21")).toBe(
      "Closed December 21",
    );
    expect(WORDS.closedOn("actioned", "December 18")).toBe(
      "Message removed December 18",
    );
  });
});
