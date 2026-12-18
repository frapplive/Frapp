import { describe, expect, it } from "vitest";
import { JOIN_WORDS } from "@repo/validation";
import { yourRoomClass, yourRoomClassLine } from "./your-room-name";

const house = (pledgeClassId: string | null) => ({
  viewer_member_id: "m1",
  members: [{ id: "m1", pledge_class_id: pledgeClassId }],
  classes: [{ id: "f26", name: "Fall 2026" }],
});

describe("Your room's class", () => {
  it("is the member's own class in the house", () => {
    expect(yourRoomClass(house("f26"))).toBe("Fall 2026");
    expect(yourRoomClass(house(null))).toBeNull();
  });

  it("writes the class on the room, or who sets it, and nothing while the house is read", () => {
    expect(yourRoomClassLine(house("f26"))).toBe("Fall 2026");
    expect(yourRoomClassLine(house(null))).toBe(JOIN_WORDS.classSetBy);
    expect(yourRoomClassLine(undefined)).toBeNull();
  });
});
