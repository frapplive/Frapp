import { describe, expect, it } from "vitest";
import { conversationAttendance } from "./conversation-attendance";
import { attendanceTierEntry } from "./event-attendance";

const ROLE = "11111111-1111-4111-8111-111111111111";
const TIER = "22222222-2222-4222-8222-222222222222";
const PEOPLE = ["u1", "u2"];
const byName = {
  everyone: "not_invited",
  roles: {},
  people: { u1: "optional", u2: "optional" },
};

describe("conversationAttendance (#9181)", () => {
  it("is Everyone from a channel the whole chapter sees", () => {
    expect(
      conversationAttendance({ type: "PUBLIC", who_can_see: null }, PEOPLE),
    ).toEqual({ everyone: "optional", roles: {}, people: {} });
  });

  it("is the roles a channel is for, tiers included", () => {
    expect(
      conversationAttendance(
        { type: "ROLE_GATED", who_can_see: [`role:${ROLE}`, `tier:${TIER}`] },
        PEOPLE,
      ),
    ).toEqual({
      everyone: "not_invited",
      roles: { [ROLE]: "optional", [attendanceTierEntry(TIER)]: "optional" },
      people: {},
    });
  });

  it("is the people, one by one, anywhere else", () => {
    for (const type of ["DM", "GROUP_DM", "PRIVATE"]) {
      expect(conversationAttendance({ type }, PEOPLE)).toEqual(byName);
    }
  });

  it("is the people when a list names anyone roles can't", () => {
    expect(
      conversationAttendance(
        { type: "ROLE_GATED", who_can_see: [`role:${ROLE}`, "chat:moderate"] },
        PEOPLE,
      ),
    ).toEqual(byName);
  });

  it("is null while the people it has to name aren't known", () => {
    expect(conversationAttendance({ type: "PRIVATE" }, null)).toBeNull();
    // Said without them, so nothing is missing.
    expect(
      conversationAttendance({ type: "PUBLIC", who_can_see: null }, null),
    ).not.toBeNull();
    expect(
      conversationAttendance(
        { type: "ROLE_GATED", who_can_see: [`role:${ROLE}`] },
        null,
      ),
    ).not.toBeNull();
  });
});
