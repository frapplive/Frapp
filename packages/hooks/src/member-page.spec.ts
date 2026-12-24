import { describe, expect, it } from "vitest";
import {
  memberCardFacts,
  memberContactCopy,
  memberHistoryAsked,
  memberDetails,
  memberJoinFacts,
  memberMarks,
  memberMenuActions,
  memberRoleLine,
  type MemberMenuIcon,
  type MemberPageMember,
} from "./member-page";
import { formatWeekdayDay } from "@repo/formatting";
import { DEFAULT_POINT_WORDS } from "@repo/validation";
import type { ChapterRole } from "./chapter-roles";
import type { Directory } from "./use-directory";

const ICONS: Record<MemberMenuIcon, string> = {
  edit: "edit",
  role: "role",
  adjust: "adjust",
  restore: "restore",
  ring: "ring",
  message: "message",
  copy: "copy",
  remove: "remove",
  timeOut: "timeOut",
  mute: "mute",
  block: "block",
};

const dir = (giveRole: boolean) => ({
  can: {
    invite: false,
    giveRole,
    order: false,
    seesPhoneReach: false,
    copyEmails: false,
  },
  chapterName: "Alpha Beta",
  pointWords: DEFAULT_POINT_WORDS,
});

const moderation = {
  self: false,
  timeoutRunning: false,
  mutes: [],
  blocked: false,
  name: "Sam",
  onUnmute: () => {},
};

const labels = (entries: ReturnType<typeof memberMenuActions<string>>) =>
  entries.map((entry) => (entry === "separator" ? "—" : entry.label));

describe("memberMenuActions (#7898 row 6)", () => {
  it("puts an exec's actions in Paul's order, Block and Remove last", () => {
    expect(
      labels(
        memberMenuActions({
          profile: {
            viewer_can_edit_profile: true,
            viewer_can_remove: true,
            viewer_can_timeout: true,
            viewer_can_mute: true,
          },
          dir: dir(true),
          givable: [{}],
          ask: () => {},
          icons: ICONS,
          moderation,
          canAdjust: true,
          canRestore: true,
          giveRing: "beta",
        }),
      ),
    ).toEqual([
      "Roles",
      "Adjust points",
      "Restore extension requests",
      "Edit name and year",
      "Put on beta",
      "Time out",
      "Mute in all channels",
      "—",
      "Block Sam",
      "Remove from Alpha Beta",
    ]);
  });

  it("gives a committee chair only what they hold", () => {
    expect(
      labels(
        memberMenuActions({
          profile: {
            viewer_can_edit_profile: false,
            viewer_can_remove: false,
            viewer_can_timeout: false,
            viewer_can_mute: false,
          },
          dir: dir(true),
          givable: [{}],
          ask: () => {},
          icons: ICONS,
          moderation,
          plain: { message: () => {} },
        }),
      ),
    ).toEqual(["Roles", "—", "Block Sam"]);
  });

  it("gives a member Message and Copy before Block, never a lone Block", () => {
    expect(
      labels(
        memberMenuActions({
          profile: undefined,
          dir: dir(false),
          givable: [],
          ask: () => {},
          icons: ICONS,
          moderation,
          plain: {
            message: () => {},
            copy: { label: "Copy number", onSelect: () => {} },
          },
        }),
      ),
    ).toEqual(["Message", "Copy number", "—", "Block Sam"]);
  });

  it("asks for the right thing", () => {
    const asked: string[] = [];
    const entries = memberMenuActions({
      profile: undefined,
      dir: dir(true),
      givable: [{}],
      ask: (what) => asked.push(what),
      icons: ICONS,
      moderation: { ...moderation, self: true },
      canAdjust: true,
    });
    for (const entry of entries) if (entry !== "separator") entry.onSelect();
    expect(asked).toEqual(["role", "adjust"]);
  });
});

describe("memberMarks (#7898 row 14)", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  it("draws a timeout, each mute, a block on extensions and the phone's reach as symbols", () => {
    const marks = memberMarks({
      timeoutUntil: "2026-12-14T15:00:00Z",
      mutes: [{ channelId: "c1", channelName: "general" }],
      blockedFromExtensions: true,
      reach: { state: "off" },
      now,
    });
    expect(marks.map((mark) => [mark.key, mark.status])).toEqual([
      ["timeout", "waiting"],
      ["mute:c1", "absent"],
      ["extensions", "waiting"],
      ["reach", "absent"],
    ]);
    expect(marks[0]!.word).toBe("Timed out");
    expect(marks[0]!.detail).toBe("3 hours left");
    expect(marks[1]!.word).toBe("Muted in #general");
    expect(marks[1]!.detail).toBeUndefined();
    expect(marks[3]!.word).toBe("Notifications off");
  });

  it("is empty for a member with nothing running", () => {
    expect(
      memberMarks({
        timeoutUntil: "2026-12-13T15:00:00Z",
        mutes: [],
        blockedFromExtensions: false,
        reach: null,
        now,
      }),
    ).toEqual([]);
  });
});

describe("memberDetails (#7898 row 3)", () => {
  it("keeps the answers given, in the words today's profile shows", () => {
    expect(
      memberDetails([
        {
          field_id: "f1",
          key: "shirt",
          label: "Shirt size",
          type: "text",
          visibility: "chapter",
          value: "L",
        },
        {
          field_id: "f2",
          key: "allergies",
          label: "Allergies",
          type: "text",
          visibility: "exec",
          value: "  ",
        },
      ]),
    ).toEqual([{ id: "f1", label: "Shirt size", value: "L" }]);
    expect(memberDetails(undefined)).toEqual([]);
  });
});

describe("memberJoinFacts (R8Exec)", () => {
  type Recent = Directory["invited"]["recent"][number];
  const invite = (over: Partial<Recent> = {}): Recent => ({
    id: "inv-1",
    token: "tok-1",
    role: "member",
    extra_roles: [],
    extraRoles: [],
    email: "sam@example.edu",
    reusable: false,
    status: "joined",
    created_at: "2026-11-30T15:00:00Z",
    expires_at: "2026-12-07T15:00:00Z",
    invited_by_id: "u-paul",
    invited_by_name: "Paul Carlson",
    joined_user_id: "u-sam",
    joined_name: "Sam Ortiz",
    joined_at: "2026-12-02T15:00:00Z",
    use_count: 1,
    ...over,
  });
  const member = (over: Record<string, unknown> = {}) =>
    ({
      user_id: "u-sam",
      has_completed_onboarding: true,
      created_at: "2026-12-01T15:00:00Z",
      ...over,
    }) as unknown as MemberPageMember;
  const facts = (m: MemberPageMember, recent: Recent[]) =>
    memberJoinFacts(m, {
      invited: { recent } as unknown as Directory["invited"],
    }).map((fact) => [fact.key, fact.label, fact.value]);

  it("says the day they joined and who invited them", () => {
    expect(facts(member(), [invite()])).toEqual([
      ["joined", "Joined", formatWeekdayDay("2026-12-02T15:00:00Z")],
      ["invitedBy", "Invited by", "Paul Carlson"],
    ]);
  });

  it("names the chapter link for one who joined by the reusable link", () => {
    expect(facts(member(), [invite({ reusable: true, email: null })])).toEqual([
      ["joined", "Joined", formatWeekdayDay("2026-12-02T15:00:00Z")],
      ["invitedBy", "Invited by", "The chapter link"],
    ]);
  });

  it("dates one still setting up, with no invite, from when they were added", () => {
    expect(
      facts(member({ has_completed_onboarding: false }), [
        invite({ joined_user_id: "u-someone-else" }),
      ]),
    ).toEqual([["joined", "Joined", formatWeekdayDay("2026-12-01T15:00:00Z")]]);
  });

  it("says nothing of one who finished setting up and joined by no recent invite", () => {
    expect(facts(member(), [])).toEqual([]);
    // A row that ran out isn't a join.
    expect(facts(member(), [invite({ status: "expired" })])).toEqual([]);
  });
});

describe("memberRoleLine (Paul, 2026-12-17)", () => {
  const chapterRole = (id: string, name: string): ChapterRole =>
    ({
      id,
      name,
      color: null,
      permissions: [],
      is_system: false,
      system_key: null,
      locked: false,
    }) as unknown as ChapterRole;
  const held = [
    chapterRole("r1", "Corresponding Secretary"),
    chapterRole("r2", "Brotherhood Chair"),
    chapterRole("r3", "Social Committee"),
    chapterRole("r4", "Rush Committee"),
    chapterRole("r5", "Intramurals"),
  ];
  const names = (roles: ChapterRole[]) => roles.map((role) => role.name);

  it("leads with the role their title names, and keeps three chips showing in all", () => {
    const line = memberRoleLine(held, "Corresponding Secretary", false);
    expect(line.titleRole?.id).toBe("r1");
    expect(names(line.cut.shown)).toEqual([
      "Brotherhood Chair",
      "Social Committee",
    ]);
    expect(line.cut.hidden).toBe(2);
  });

  it("opens to every role but the title, which already leads", () => {
    const line = memberRoleLine(held, "Corresponding Secretary", true);
    expect(names(line.cut.shown)).toEqual(names(held.slice(1)));
  });

  it("leaves an alumnus's roles all in the fold, their line staying words", () => {
    const line = memberRoleLine(held, null, false);
    expect(line.titleRole).toBeNull();
    expect(names(line.cut.shown)).toEqual(names(held.slice(0, 3)));
  });

  it("draws no title chip when the title names no role they hold", () => {
    expect(memberRoleLine(held, "President", false).titleRole).toBeNull();
    expect(memberRoleLine([], null, false).cut.shown).toEqual([]);
  });
});

describe("memberCardFacts (Paul, 2026-12-17: one card, shorter)", () => {
  const fact = (key: string, label: string, value: string) =>
    ({ key, label, value }) as Parameters<typeof memberCardFacts>[0][number];

  it("drops the fraternal order and joins the class and its year on one line", () => {
    expect(
      memberCardFacts([
        fact("class", "Pledge class", "Fall 2024"),
        fact("order", "Bond number", "7"),
        fact("year", "Graduating", "2027"),
        fact("major", "Major", "Finance"),
      ]),
    ).toEqual([
      fact("class", "Pledge class", "Fall 2024, graduating 2027"),
      fact("major", "Major", "Finance"),
    ]);
  });

  it("keeps the class or the year under its own label when only one is known", () => {
    expect(memberCardFacts([fact("year", "Graduating", "2027")])).toEqual([
      fact("year", "Graduating", "2027"),
    ]);
    expect(
      memberCardFacts([fact("class", "Pledge class", "Fall 2024")]),
    ).toEqual([fact("class", "Pledge class", "Fall 2024")]);
  });
});

describe("memberContactCopy and memberHistoryAsked, one home for both apps", () => {
  it("copies the number first, else the email, else nothing", () => {
    expect(
      memberContactCopy({ phone: " +15185550142 ", email: "a@b.edu" })?.value,
    ).toBe("+15185550142");
    expect(memberContactCopy({ phone: " ", email: "a@b.edu" })?.value).toBe(
      "a@b.edu",
    );
    expect(memberContactCopy({ phone: null, email: null })).toBeNull();
    // Apple's hidden address refuses mail, so it is no contact (#8922).
    expect(
      memberContactCopy({ email: "k7q2@privaterelay.appleid.com" }),
    ).toBeNull();
  });

  it("asks for the history of a member points include, where the chapter keeps them, never your own", () => {
    const dir = (points = true) =>
      ({
        modules: { points },
        viewerId: "me",
        includes: (area: string, roleIds: readonly string[]) =>
          area !== "points" || !roleIds.includes("no-points"),
      }) as never;
    const asked = (user_id: string, role_ids: string[], points?: boolean) =>
      memberHistoryAsked({ user_id, role_ids }, dir(points));
    expect(asked("u1", ["active"])).toBe(true);
    expect(asked("u1", ["active", "no-points"])).toBe(false);
    expect(asked("me", ["active"])).toBe(false);
    expect(asked("u1", ["active"], false)).toBe(false);
  });
});
