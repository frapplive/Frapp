import { describe, expect, it } from "vitest";
import {
  CHAPTER_LOG_KINDS,
  chapterLogChanges,
  chapterLogChangeText,
  chapterLogKindActions,
  chapterLogPhrase,
  chapterLogSubject,
  chapterLogTargetUserId,
  chapterLogWindowStart,
} from "./chapter-logs";

const PAUL = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const ETHAN = "9b2c1a10-1111-4222-8333-444455556666";

describe("chapter logs", () => {
  it("files every action under at most one kind", () => {
    const seen = new Set<string>();
    for (const kind of CHAPTER_LOG_KINDS) {
      for (const action of kind.actions) {
        expect(seen.has(action), action).toBe(false);
        seen.add(action);
      }
    }
    expect(chapterLogKindActions("roles")).toContain("role_created");
    expect(chapterLogKindActions("nope")).toBeNull();
  });

  it("names the AI switch keyed nudges as Settings does (#8271)", () => {
    expect(
      chapterLogChanges({ nudges: { from: true, to: false } }).map(
        (change) => change.field,
      ),
    ).toEqual(["more time on tasks"]);
  });

  it("names a role's switches as its page does (#8816)", () => {
    expect(
      chapterLogChanges({
        included_in_events: { from: true, to: false },
        self_assignable: { from: false, to: true },
      }).map((change) => change.field),
    ).toEqual(["events for everyone", "non-chapter business"]);
  });

  it("reads an action as words, a new one included", () => {
    expect(chapterLogPhrase("role_created")).toBe("added a role");
    expect(chapterLogPhrase("member_name_changed")).toBe("member name changed");
    expect(chapterLogPhrase("member_renamed")).toBe("changed their name");
  });

  it("names the record a row added or removed", () => {
    expect(
      chapterLogSubject({
        role: { from: null, to: { id: "x", name: "On Campus" } },
      }),
    ).toBe("On Campus");
    expect(
      chapterLogSubject({ group: { from: { name: "Third Floor" }, to: null } }),
    ).toBe("Third Floor");
    expect(chapterLogSubject({ name: { from: "A", to: "B" } })).toBeNull();
  });

  // #5817: a join, leave or edit records the role's name.
  it("names the role a row recorded by name", () => {
    expect(
      chapterLogSubject({
        member_id: { from: null, to: "m1" },
        role_name: "Intramurals",
      }),
    ).toBe("Intramurals");
    expect(chapterLogSubject({ role_name: "  " })).toBeNull();
    // The name is the subject, never a changed field.
    expect(chapterLogChanges({ role_name: "Intramurals" })).toEqual([]);
  });

  it("says a role's email and access in Drive (#6598)", () => {
    const diff = {
      role_name: "Treasurer",
      email: { from: null, to: "treasurer@example.com" },
    };
    expect(chapterLogSubject(diff)).toBe("Treasurer");
    expect(chapterLogChanges(diff).map(chapterLogChangeText)).toEqual([
      "email: none → treasurer@example.com",
    ]);
    const before = { beforeAName: true };
    expect(chapterLogPhrase("role_email_set", before)).toBe("set the email of");
    expect(chapterLogPhrase("role_email_removed", before)).toBe(
      "removed the email of",
    );
    expect(chapterLogKindActions("roles")).toEqual(
      expect.arrayContaining(["role_email_set", "role_email_removed"]),
    );

    expect(chapterLogPhrase("drive_access_on")).toBe(
      "turned on Access in Drive follows Frapp",
    );
    expect(chapterLogPhrase("drive_access_off")).toBe(
      "turned off Access in Drive follows Frapp",
    );
    expect(chapterLogKindActions("settings")).toEqual(
      expect.arrayContaining(["drive_access_on", "drive_access_off"]),
    );
  });

  it("names the class, class year or major a ping or color change was about (#6317)", () => {
    const diff = {
      mentionable: { from: true, to: false },
      group_name: "Fall 2025",
      group_kind: "pledge_class",
    };
    expect(chapterLogSubject(diff)).toBe("Fall 2025");
    expect(chapterLogChanges(diff)).toEqual([
      { field: "mentionable", from: "on", to: "off" },
    ]);
    expect(
      chapterLogPhrase("chapter_group_mention_updated", { beforeAName: true }),
    ).toBe("changed who can @mention");
    expect(chapterLogPhrase("chapter_group_color_updated")).toBe(
      "changed the color of a class, class year or major",
    );
    // A manual group's edit from before #6290 still reads as one.
    expect(chapterLogPhrase("chapter_group_updated")).toBe("edited a group");
    expect(chapterLogKindActions("roles")).toEqual(
      expect.arrayContaining([
        "chapter_group_mention_updated",
        "chapter_group_color_updated",
      ]),
    );
  });

  it("names the member a row records by user id, but not its own actor", () => {
    expect(
      chapterLogTargetUserId({ actor_user_id: PAUL, diff: { user_id: ETHAN } }),
    ).toBe(ETHAN);
    expect(
      chapterLogTargetUserId({
        actor_user_id: ETHAN,
        diff: { user_id: ETHAN },
      }),
    ).toBeNull();
    expect(
      chapterLogTargetUserId({ actor_user_id: PAUL, diff: { user_id: "m1" } }),
    ).toBeNull();
    expect(
      chapterLogTargetUserId({ actor_user_id: PAUL, diff: {} }),
    ).toBeNull();
  });

  it("reads a member action before the name it is about", () => {
    expect(chapterLogPhrase("presidency_transferred")).toBe(
      "handed over the presidency",
    );
    expect(
      chapterLogPhrase("presidency_transferred", { beforeAName: true }),
    ).toBe("handed the presidency to");
    expect(
      chapterLogPhrase("member_profile_corrected", { beforeAName: true }),
    ).toBe("edited the profile of");
    expect(chapterLogPhrase("role_self_joined", { beforeAName: true })).toBe(
      "joined",
    );
    // An action with no such words keeps its phrase.
    expect(chapterLogPhrase("role_updated", { beforeAName: true })).toBe(
      "edited a role",
    );
  });

  it("shows a field's values only when a person can read them", () => {
    const changes = chapterLogChanges({
      name: { from: "Non-Brothers", to: "Non-Brothers/PNMs" },
      ask: { from: false, to: true },
      logo_path: {
        from: "chapters/a/branding/logo-1.png",
        to: "chapters/a/branding/logo-2.png",
      },
      birthday_channel_id: {
        from: null,
        to: "ad716a62-5426-4aaa-b578-8e6653fc5dd0",
      },
      permissions: { added: [], removed: ["channels:manage"] },
      role: { from: null, to: { name: "On Campus" } },
    });
    expect(changes.map(chapterLogChangeText)).toEqual([
      "name: Non-Brothers → Non-Brothers/PNMs",
      "ask: off → on",
      "logo path",
      // `birthday_channel_id` holds an id, so it is left out.
      "permissions",
    ]);
  });

  it("shows a moderation entry's channel and length as they were recorded", () => {
    // #6006, #6334: the member is the row's subject; the channel and the
    // length are its lines. Ids and the end time stay out.
    expect(
      chapterLogChanges({
        user_id: "0a000000-0000-4000-8000-000000000001",
        channel_id: "0a000000-0000-4000-8000-000000000002",
        channel: "#general",
      }).map(chapterLogChangeText),
    ).toEqual(["channel: #general"]);
    expect(
      chapterLogChanges({
        user_id: "0a000000-0000-4000-8000-000000000001",
        duration: "1 hour",
        until: "2026-11-30T18:00:00.000Z",
      }).map(chapterLogChangeText),
    ).toEqual(["duration: 1 hour"]);
    expect(chapterLogPhrase("member_muted")).toBe("muted a member");
    expect(chapterLogKindActions("members")).toContain("member_unmuted");
  });

  it("counts a window back from now", () => {
    const now = new Date("2026-11-21T00:00:00.000Z");
    expect(chapterLogWindowStart("7d", now)).toBe("2026-11-14T00:00:00.000Z");
    expect(chapterLogWindowStart("any", now)).toBeUndefined();
  });
});
