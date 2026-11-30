import { describe, expect, it } from "vitest";
import {
  attendancePeopleRows,
  attendancePeopleToAdd,
  attendancePersonStart,
} from "./attendance-people";

const MEMBERS = [
  { user_id: "u-sam", display_name: "Sam Lee" },
  { user_id: "u-alex", display_name: "Alex Kim" },
  { user_id: "u-jo", display_name: "Jo Park" },
];

describe("Who's coming people (#6304)", () => {
  it("lists the people a draft names by name, keeping one who left", () => {
    const rows = attendancePeopleRows(
      {
        everyone: "optional",
        roles: {},
        people: {
          "u-sam": "not_invited",
          "u-alex": "required",
          gone12: "optional",
        },
      },
      MEMBERS,
    );
    expect(rows.map((row) => [row.name, row.status])).toEqual([
      ["Alex Kim", "required"],
      ["Member gone12", "optional"],
      ["Sam Lee", "not_invited"],
    ]);
  });

  it("offers only the members not named yet", () => {
    expect(
      attendancePeopleToAdd(
        { everyone: "optional", roles: {}, people: { "u-alex": "required" } },
        MEMBERS,
      ).map((member) => member.name),
    ).toEqual(["Jo Park", "Sam Lee"]);
  });

  it("starts a new person on the answer that sets them apart", () => {
    expect(
      attendancePersonStart({ everyone: "not_invited", roles: {} }, true),
    ).toBe("optional");
    expect(
      attendancePersonStart({ everyone: "optional", roles: {} }, true),
    ).toBe("required");
    expect(
      attendancePersonStart({ everyone: "optional", roles: {} }, false),
    ).toBe("optional");
    expect(
      attendancePersonStart(
        { calendarOnly: true, everyone: "optional", roles: {} },
        true,
      ),
    ).toBe("not_invited");
  });
});
