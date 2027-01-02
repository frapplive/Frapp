import { describe, expect, it } from "vitest";
import {
  CHAPTER_LOG_ANY,
  chapterLogFilterRows,
  chapterLogRow,
  groupChapterLogRows,
  type ChapterLogEntry,
} from "./chapter-logs";

const PAUL = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const ETHAN = "9b2c1a10-1111-4222-8333-444455556666";
const names: Record<string, string> = { [PAUL]: "Paul", [ETHAN]: "Ethan" };
const nameFor = (id: string) => names[id] ?? null;

function entry(over: Partial<ChapterLogEntry>): ChapterLogEntry {
  return {
    id: "e1",
    chapter_id: "c1",
    actor_user_id: PAUL,
    action: "chapter_profile_updated",
    target_type: "chapter",
    target_id: "c1",
    diff: {},
    member_visible: true,
    created_at: "2026-11-21T14:32:00.000Z",
    target_label: null,
    ...over,
  } as ChapterLogEntry;
}

describe("what a line opens", () => {
  const about = (over: Partial<ChapterLogEntry>) =>
    chapterLogRow(entry({ target_id: "t1", ...over }), nameFor).about;

  it("is the page of Settings that holds a role, a tier or a field", () => {
    expect(about({ action: "role_updated", target_type: "role" })).toEqual({
      to: "page",
      home: { page: "roles", view: "role" },
      item: "t1",
    });
    expect(
      about({ action: "role_tier_created", target_type: "role_tier" }),
    ).toMatchObject({ home: { view: "tier" }, item: "t1" });
    expect(
      about({
        action: "chapter_custom_field_updated",
        target_type: "chapter_custom_field",
      }),
    ).toMatchObject({ home: { page: "members", view: "fields" }, item: "t1" });
    // The email went, and the role is still there.
    expect(
      about({ action: "role_email_removed", target_type: "role" }),
    ).toMatchObject({ home: { view: "role" }, item: "t1" });
    expect(about({ action: "chapter_profile_updated" })).toEqual({
      to: "page",
      home: { page: "chapter-profile" },
    });
  });

  it("is the member it was done to, or who changed their own", () => {
    const member = { target_type: "member" };
    expect(
      about({ ...member, action: "member_muted", diff: { user_id: ETHAN } }),
    ).toEqual({ to: "member", userId: ETHAN });
    expect(
      about({ ...member, action: "member_renamed", actor_user_id: ETHAN }),
    ).toEqual({ to: "member", userId: ETHAN });
    // Its line is about the chapter, and names the new President.
    expect(
      about({ action: "presidency_transferred", diff: { user_id: ETHAN } }),
    ).toEqual({ to: "member", userId: ETHAN });
  });

  it("is nothing once it is gone, or where the line names nobody", () => {
    expect(about({ action: "role_deleted", target_type: "role" })).toBeNull();
    expect(
      about({
        action: "member_removed",
        target_type: "member",
        diff: { user_id: ETHAN },
      }),
    ).toBeNull();
    expect(
      about({ action: "president_orphaned", target_type: "member" }),
    ).toBeNull();
    expect(about({ action: "chapter_config_updated" })).toBeNull();
    expect(about({ action: "presidency_transferred" })).toBeNull();
  });
});

describe("chapterLogRow", () => {
  it("reads who, what, and the fields that changed", () => {
    const row = chapterLogRow(
      entry({ diff: { name: { from: "Old", to: "New" } } }),
      nameFor,
    );
    expect(row.actor).toBe("Paul");
    expect(row.phrase).toBe("updated the chapter profile");
    expect(row.changes).toEqual(["name: Old → New"]);
  });

  it("names the removed member as the subject", () => {
    const row = chapterLogRow(
      entry({
        action: "member_removed",
        target_type: "member",
        target_id: "m1",
        diff: { user_id: ETHAN },
      }),
      nameFor,
    );
    expect(row.phrase).toBe("removed");
    expect(row.subject).toBe("Ethan");
    expect(row.changes).toEqual([]);
  });

  it("names the role added, and never shows an id field", () => {
    const row = chapterLogRow(
      entry({
        action: "role_self_joined",
        target_type: "role",
        diff: { member_id: { from: null, to: ETHAN } },
      }),
      nameFor,
    );
    expect(row.changes).toEqual([]);
    const added = chapterLogRow(
      entry({
        action: "role_created",
        diff: { role: { from: null, to: { name: "On Campus" } } },
      }),
      nameFor,
    );
    expect(added.subject).toBe("On Campus");
  });

  // #5817: each id-only action names who or what it was about.
  it("names the subject the API resolved, for rows that record only an id", () => {
    const edited = chapterLogRow(
      entry({
        action: "member_profile_corrected",
        target_type: "member",
        target_id: "m2",
        diff: { display_name: { from: "Etan", to: "Ethan" } },
        target_label: "Ethan",
      }),
      nameFor,
    );
    expect([edited.actor, edited.phrase, edited.subject]).toEqual([
      "Paul",
      "edited the profile of",
      "Ethan",
    ]);
    const joined = chapterLogRow(
      entry({
        actor_user_id: ETHAN,
        action: "role_self_joined",
        target_type: "role",
        diff: { member_id: { from: null, to: "m2" } },
        target_label: "Intramurals",
      }),
      nameFor,
    );
    expect([joined.phrase, joined.subject]).toEqual(["joined", "Intramurals"]);
    const handed = chapterLogRow(
      entry({
        action: "presidency_transferred",
        diff: { president_member_id: { from: "m1", to: "m2" } },
        target_label: "Ethan",
      }),
      nameFor,
    );
    expect([handed.phrase, handed.subject, handed.changes]).toEqual([
      "handed the presidency to",
      "Ethan",
      [],
    ]);
    const edit = chapterLogRow(
      entry({
        action: "role_updated",
        target_type: "role",
        diff: { color: { from: "#112233", to: "#445566" } },
        target_label: "Social",
      }),
      nameFor,
    );
    expect([edit.subject, edit.changes]).toEqual([
      "Social",
      ["color: #112233 → #445566"],
    ]);
  });

  it("prefers the API's name over the roster's and the diff's", () => {
    const removed = chapterLogRow(
      entry({
        action: "member_removed",
        target_type: "member",
        diff: { user_id: ETHAN },
        target_label: "Ethan Smith",
      }),
      nameFor,
    );
    expect(removed.subject).toBe("Ethan Smith");
    const joined = chapterLogRow(
      entry({
        action: "role_self_joined",
        target_type: "role",
        diff: { role_name: "Intramurals" },
        target_label: "IM Sports",
      }),
      nameFor,
    );
    expect(joined.subject).toBe("IM Sports");
  });

  it("falls back to the names a row records, and reads plainly with none", () => {
    const handed = chapterLogRow(
      entry({
        action: "presidency_transferred",
        diff: {
          president_member_id: { from: "m1", to: "m2" },
          user_id: ETHAN,
        },
      }),
      nameFor,
    );
    expect([handed.phrase, handed.subject]).toEqual([
      "handed the presidency to",
      "Ethan",
    ]);
    const left = chapterLogRow(
      entry({
        action: "role_self_left",
        target_type: "role",
        diff: { member_id: { from: "m2", to: null }, role_name: "Intramurals" },
      }),
      nameFor,
    );
    expect(left.subject).toBe("Intramurals");
    const unnamed = chapterLogRow(
      entry({
        action: "presidency_transferred",
        diff: { president_member_id: { from: "m1", to: "m9" } },
      }),
      nameFor,
    );
    expect([unnamed.phrase, unnamed.subject]).toEqual([
      "handed over the presidency",
      null,
    ]);
  });
});

describe("groupChapterLogRows", () => {
  it("keeps the order and starts a group at each new day", () => {
    const now = new Date("2026-11-21T18:00:00.000Z");
    const rows = [
      "2026-11-21T15:00:00.000Z",
      "2026-11-21T09:00:00.000Z",
      "2026-11-14T12:00:00.000Z",
    ].map((created_at, i) =>
      chapterLogRow(entry({ id: `e${i}`, created_at }), nameFor),
    );
    const groups = groupChapterLogRows(rows, now);
    expect(groups.map((g) => g.rows.map((r) => r.id))).toEqual([
      ["e0", "e1"],
      ["e2"],
    ]);
    expect(groups[0]?.day).not.toBe(groups[1]?.day);
  });
});

describe("chapterLogFilterRows", () => {
  it("offers Kind, Person and When in that order, each led by its any", () => {
    const rows = chapterLogFilterRows([
      { user_id: PAUL, display_name: "Paul" },
      { user_id: ETHAN, display_name: "Ethan" },
    ]);
    expect(rows.map((r) => r.label)).toEqual(["Kind", "Person", "When"]);
    for (const row of rows) {
      expect(row.options[0]?.value).toBe(CHAPTER_LOG_ANY);
    }
    expect(rows[1]?.options.slice(1).map((o) => o.label)).toEqual([
      "Ethan",
      "Paul",
    ]);
  });
});
