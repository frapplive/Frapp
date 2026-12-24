import { describe, expect, it } from "vitest";
import {
  attendanceTierEntry,
  emptyAttendanceDraft,
  NO_BASE_ROLE_ENTRY,
  withRole,
} from "@repo/validation";
import { chapterEventsOff, eventWhoReach } from "./event-who-reach";

/** Who an event's Who counts, and whom it lists as Not invited (#8816). */

const roles = [
  { id: "all", name: "Everyone", system_key: "EVERYONE" },
  { id: "act", name: "Actives", system_key: "MEMBER", tier_id: "t1" },
  { id: "new", name: "New Member", system_key: "NEW_MEMBER" },
  { id: "abroad", name: "Studying abroad", included_in_events: false },
  {
    id: "alum",
    name: "Alumni",
    system_key: "ALUMNI",
    included_in_events: false,
  },
  { id: "empty", name: "On leave", included_in_events: false },
];
const members = [
  { user_id: "u1", role_ids: ["act"] },
  { user_id: "u2", role_ids: ["act"] },
  { user_id: "u3", role_ids: ["act", "abroad"] },
  { user_id: "u4", role_ids: ["alum"] },
  { user_id: "u5", role_ids: ["alum"] },
  { user_id: "u6", role_ids: [] },
  { user_id: "u7", role_ids: ["abroad"] },
  { user_id: null, role_ids: ["act"] },
];
const off = chapterEventsOff(roles)!;

describe("chapterEventsOff", () => {
  it("is not known until the roles are, which isn't nobody", () => {
    expect(chapterEventsOff(undefined)).toBeNull();
    expect(chapterEventsOff([])).toEqual([]);
    expect(off).toEqual(["abroad", "alum", "empty", NO_BASE_ROLE_ENTRY]);
  });
});

describe("eventWhoReach", () => {
  it("counts Everyone without whom it leaves out", () => {
    const reach = eventWhoReach(emptyAttendanceDraft(off), roles, members);
    expect(reach.everyone).toBe(2);
    expect(reach.countOf("alum")).toBe(2);
    expect(reach.countOf(attendanceTierEntry("t1"))).toBe(3);
  });

  it("counts the whole chapter where the event leaves nobody out", () => {
    expect(
      eventWhoReach({ everyone: "optional", roles: {} }, roles, members)
        .everyone,
    ).toBe(7);
  });

  it("keeps Everyone's count when a role is invited beside it", () => {
    const beside = withRole(emptyAttendanceDraft(off), "alum", "optional");
    expect(eventWhoReach(beside, roles, members).everyone).toBe(2);
  });

  it("lists them in the chapter's order, members with no base role last, and no role nobody holds", () => {
    const reach = eventWhoReach(emptyAttendanceDraft(off), roles, members);
    expect(
      reach.lines([NO_BASE_ROLE_ENTRY, "alum", "empty", "abroad"]),
    ).toEqual([
      { id: "abroad", count: 2, color: null },
      { id: "alum", count: 2, color: null },
      // One more has no base role and is studying abroad: that role answers.
      { id: NO_BASE_ROLE_ENTRY, count: 1, color: null },
    ]);
  });

  it("counts out of a role only those nobody invited by name", () => {
    const named = {
      ...emptyAttendanceDraft(off),
      people: { u4: "optional", u5: "not_invited" },
    } as const;
    const reach = eventWhoReach(named, roles, members);
    expect(reach.lines(["alum"])).toEqual([
      { id: "alum", count: 1, color: null },
    ]);
  });

  it("counts a whole role once it is invited, as Who does", () => {
    const invited = {
      ...withRole(emptyAttendanceDraft(off), "alum", "optional"),
      people: { u4: "optional" },
    } as const;
    const reach = eventWhoReach(invited, roles, members);
    expect(reach.lines(["alum"])).toEqual([
      { id: "alum", count: reach.countOf("alum"), color: null },
    ]);
    expect(reach.countOf("alum")).toBe(2);
  });

  it("waits for the roster, and lists them without counts when it can't be read", () => {
    const draft = emptyAttendanceDraft(off);
    const waiting = eventWhoReach(draft, roles, null);
    expect(waiting.everyone).toBeNull();
    expect(waiting.lines(["alum"])).toEqual([]);
    expect(eventWhoReach(draft, roles, null, true).lines(["alum"])).toEqual([
      { id: "alum", count: null, color: null },
    ]);
    expect(eventWhoReach(draft, undefined, members).everyone).toBeNull();
  });
});
