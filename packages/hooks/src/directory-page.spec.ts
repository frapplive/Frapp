import { describe, expect, it } from "vitest";
import {
  memberCorrection,
  sortAddressValue,
  alumnusRowLine,
  dialable,
  directorySorts,
  giveRoleOutcome,
  groupByClassYear,
  groupByOffice,
  groupByPledgeClass,
  invitedRowLine,
  invitedRowStatus,
  invitedRowTitle,
  memberFacts,
  offeredSort,
  officersOf,
  sortStanding,
  DIRECTORY_WORDS,
  type InvitedLineRow,
  directoryHeader,
  directoryListAsked,
  directoryRowMenu,
} from "./directory-page";

const member = (
  user_id: string,
  display_name: string,
  extra: Record<string, unknown> = {},
) => ({ user_id, display_name, role_ids: [] as string[], ...extra });

describe("directoryListAsked", () => {
  it("reads the list an address names, and nothing else", () => {
    for (const list of ["actives", "new", "alumni", "all", "invited"]) {
      expect(directoryListAsked(list)).toBe(list);
    }
    for (const other of ["pending", "", null, undefined]) {
      expect(directoryListAsked(other)).toBeUndefined();
    }
  });
});

describe("directorySorts", () => {
  it("offers actives Name, Office, the class word, then the standings that are on", () => {
    expect(
      directorySorts({
        list: "actives",
        classWord: "Pledge class",
        points: true,
        service: true,
      }).map((o) => [o.value, o.label, o.says]),
    ).toEqual([
      ["name:asc", "Name", "Sorted by name"],
      ["office", "Office", "Sorted by office"],
      ["order:asc", "Pledge class", "Sorted by pledge class"],
      ["points:desc", "Most points", "Sorted by most points"],
      ["service:desc", "Most service hours", "Sorted by most service hours"],
    ]);
  });

  it("leaves out the class sort for a chapter that keeps no classes, and standings whose module is off", () => {
    expect(
      directorySorts({
        list: "actives",
        classWord: null,
        points: false,
        service: false,
      }).map((o) => o.value),
    ).toEqual(["name:asc", "office"]);
  });

  it("offers alumni Name and Class year, and Invited nothing", () => {
    const base = { classWord: "Line", points: true, service: true };
    expect(
      directorySorts({ list: "alumni", ...base }).map((o) => o.value),
    ).toEqual(["name:asc", "year"]);
    expect(directorySorts({ list: "invited", ...base })).toEqual([]);
  });

  it("falls back to name for a sort the list doesn't offer", () => {
    const options = directorySorts({
      list: "actives",
      classWord: null,
      points: false,
      service: false,
    });
    expect(offeredSort("points:desc", options)).toBe("name:asc");
    expect(offeredSort("office", options)).toBe("office");
    expect(offeredSort(null, options)).toBe("name:asc");
  });

  it("names the standing a sort ranks by", () => {
    expect(sortStanding("points:desc")).toBe("points");
    expect(sortStanding("service:desc")).toBe("service");
    expect(sortStanding("office")).toBeNull();
  });
});

describe("officersOf", () => {
  const role = (id: string, tier_id: string | null, extra = {}) => ({
    id,
    name: id,
    display_order: 1,
    tier_id,
    ...extra,
  });
  const roles = [
    role("president", null, { permissions: ["*"] }),
    role("treasurer", "exec", { display_order: 3 }),
    role("secretary", "exec", { display_order: 2 }),
    role("chair", "chairs"),
    role("gym", "exec", { self_assignable: true }),
    role("new", "chairs", { is_system: true, system_key: "NEW_MEMBER" }),
  ];
  const positions = new Map([
    ["exec", 1],
    ["chairs", 2],
  ]);
  const names = (held: Record<string, string[]>) =>
    officersOf({
      members: Object.entries(held).map(([name, role_ids]) =>
        member(name, name, { role_ids }),
      ),
      roles,
      positions,
    }).map((m) => m.display_name);

  it("is the President and the highest tier anyone holds, by rank then last name", () => {
    expect(
      names({
        "Cole Hartman": ["chair"],
        "Ty Nash": ["treasurer"],
        "Sam Zell": ["secretary"],
        "Ann Blake": ["secretary"],
        "Marcus Ellison": ["president"],
      }),
    ).toEqual(["Marcus Ellison", "Ann Blake", "Sam Zell", "Ty Nash"]);
  });

  it("is the next tier down while the top one is vacant", () => {
    expect(names({ "Cole Hartman": ["chair"], "Ann Blake": [] })).toEqual([
      "Cole Hartman",
    ]);
  });

  it("is never a base role, a role members pick themselves, or nobody", () => {
    expect(names({ "Ann Blake": ["new"], "Sam Zell": ["gym"] })).toEqual([]);
    expect(names({})).toEqual([]);
  });
});

describe("groupByOffice", () => {
  const tiers = [
    { id: "t2", name: "Committee chairs", position: 2 },
    { id: "t1", name: "Cabinet", position: 1 },
  ];
  const positions = new Map([
    ["t1", 1],
    ["t2", 2],
  ]);
  const roles = [
    { id: "pres", name: "President", display_order: 1, tier_id: "t1" },
    { id: "tres", name: "Treasurer", display_order: 2, tier_id: "t1" },
    { id: "events", name: "Events Chair", display_order: 1, tier_id: "t2" },
    { id: "rec", name: "Recruitment Committee", display_order: 5 },
    {
      id: "everyone",
      name: "Everyone",
      display_order: 0,
      is_system: true,
      system_key: "EVERYONE",
    },
    {
      id: "actives",
      name: "Actives",
      display_order: 3,
      is_system: true,
      system_key: "MEMBER",
    },
  ];
  const members = [
    member("u1", "Elias Brandt", { role_ids: ["pres", "everyone", "actives"] }),
    member("u2", "Cole Hartman", { role_ids: ["rec", "actives"] }),
    member("u3", "Aaron Blake", { role_ids: ["rec"] }),
  ];

  it("groups offices by tier, top tier first and in full, then the roles in no tier", () => {
    const sections = groupByOffice({ members, roles, tiers, positions });
    expect(sections.map((s) => [s.title, s.cut])).toEqual([
      ["Cabinet", false],
      ["Committee chairs", true],
      [DIRECTORY_WORDS.otherRoles, true],
    ]);
    expect(
      sections[0]!.rows.map((row) => [
        row.role.name,
        row.holders.map((h) => h.display_name),
      ]),
    ).toEqual([
      ["President", ["Elias Brandt"]],
      ["Treasurer", []],
    ]);
    expect(sections[2]!.rows[0]!.holders.map((h) => h.display_name)).toEqual([
      "Aaron Blake",
      "Cole Hartman",
    ]);
  });

  it("never lists the Everyone role or a base role as an office", () => {
    const names = groupByOffice({ members, roles, tiers, positions }).flatMap(
      (s) => s.rows.map((r) => r.role.name),
    );
    expect(names).not.toContain("Everyone");
    expect(names).not.toContain("Actives");
  });
});

describe("groupByPledgeClass", () => {
  const classes = [
    { id: "c1", name: "Fall 2023" },
    { id: "c2", name: "Spring 2024" },
    { id: "c3", name: "Fall 2024" },
  ];

  it("lists classes oldest first in fraternal order, each row with its chapter-wide place", () => {
    const sections = groupByPledgeClass({
      members: [
        member("a", "Zed", { pledge_class_id: "c2", fraternal_position: 1 }),
        member("b", "Amy", { pledge_class_id: "c1", fraternal_position: 2 }),
        member("c", "Bo", { pledge_class_id: "c1", fraternal_position: 1 }),
        member("d", "Cy"),
      ],
      classes,
      noneTitle: "No pledge class",
    });
    expect(
      sections.map((s) => [
        s.title,
        s.rows.map((r) => [r.member.display_name, r.rank]),
      ]),
    ).toEqual([
      [
        "Fall 2023",
        [
          ["Bo", 1],
          ["Amy", 2],
        ],
      ],
      ["Spring 2024", [["Zed", 3]]],
      ["No pledge class", [["Cy", null]]],
    ]);
  });
});

describe("groupByClassYear", () => {
  it("groups alumni by graduating year, newest first, then those with none", () => {
    const sections = groupByClassYear([
      member("a", "Theo", { graduation_year: 2025 }),
      member("b", "Jack", { graduation_year: 2026 }),
      member("c", "Al"),
    ]);
    expect(sections.map((s) => s.title)).toEqual([
      "Class of 2026",
      "Class of 2025",
      "No class year",
    ]);
  });
});

describe("alumnusRowLine", () => {
  it("reads the class, city and company that were filled in", () => {
    expect(
      alumnusRowLine({ graduation_year: 2024, current_city: "Denver" }),
    ).toBe("Class of 2024 · Denver");
    expect(alumnusRowLine({})).toBeNull();
  });
});

describe("memberFacts", () => {
  it("reads like a contact, leaving out what the member hasn't given", () => {
    expect(
      memberFacts({
        member: {
          graduation_year: 2027,
          major: "Finance",
          birthday_month: 3,
          birthday_day: 4,
          phone: "+15185550142",
          email: "cole@example.edu",
          pronouns: "he/him",
          created_at: "2024-03-15T12:00:00Z",
          // A typed number is no longer shown (#6529): the place is.
          order_number: 3,
        } as Parameters<typeof memberFacts>[0]["member"],
        className: "Fall 2024",
        place: 7,
        orderWord: "Bond number",
        classWord: "Pledge class",
      }).map((f) => [f.label, f.value]),
    ).toEqual([
      ["Phone", "(518) 555-0142"],
      ["Email", "cole@example.edu"],
      ["Birthday", "March 4"],
      ["Major", "Finance"],
      ["Pronouns", "he/him"],
      // Short facts, never "Fall 2024, number 7" (#7898 row 14).
      ["Pledge class", "Fall 2024"],
      ["Bond number", "7"],
      ["Graduating", "2027"],
      ["Member since", "March 2024"],
    ]);
  });

  it("leaves the place out without the chapter's word for its order", () => {
    const facts = memberFacts({
      member: {},
      className: "Fall 2024",
      place: 7,
      classWord: "Pledge class",
    });
    expect(facts.map((f) => f.key)).toEqual(["class"]);
  });

  it("leads an alumnus with where they work and live", () => {
    const facts = memberFacts({
      member: {
        is_alumni: true,
        current_company: "Halden Partners",
        current_city: "Chicago",
        email: "jack@example.com",
      },
      className: null,
      classWord: "Pledge class",
    });
    expect(facts.map((f) => f.key)).toEqual(["company", "city", "email"]);
  });

  it("says an address is hidden by Apple, and leaves out a stand-in (#8922)", () => {
    const of = (email: string) =>
      memberFacts({ member: { email }, className: null, classWord: "Line" });
    expect(of("k7q2@privaterelay.appleid.com")).toEqual([
      { key: "emailHidden", label: "Email", value: "Hidden by Apple" },
    ]);
    expect(of("abc@users.invalid")).toEqual([]);
  });

  it("lists the other emails a member shares after the one they prefer (#8944)", () => {
    expect(
      memberFacts({
        member: { email: "c@work.test", other_emails: ["a@school.test"] },
        className: null,
        classWord: "Line",
      }).map((fact) => [fact.label, fact.value]),
    ).toEqual([
      ["Email", "c@work.test"],
      ["Other email", "a@school.test"],
    ]);
  });

  it("keeps the raw number to call or text", () => {
    const phone = memberFacts({
      member: { phone: "+15185550142" },
      className: null,
      classWord: "Pledge class",
    })[0]!;
    expect(phone.raw).toBe("+15185550142");
    expect(dialable("(518) 555-0142")).toBe("5185550142");
    expect(dialable("+1 518 555 0142")).toBe("+15185550142");
  });
});

describe("directoryHeader (#7898 row 13)", () => {
  const base = {
    canInvite: true,
    canGiveRole: true,
    canCopyEmails: false,
    hasMyLink: true,
  };
  it("keeps Invite as the one button on Actives", () => {
    expect(directoryHeader({ ...base, list: "actives" })).toEqual({
      button: "invite",
      more: ["myLink", "giveRoleToSeveral"],
      lone: null,
    });
  });
  it("moves Invite into ... on Alumni and Invited", () => {
    expect(directoryHeader({ ...base, list: "alumni" }).more).toEqual([
      "myLink",
      "giveRoleToSeveral",
      "invite",
    ]);
    expect(directoryHeader({ ...base, list: "invited" })).toEqual({
      button: null,
      more: ["myLink", "invite"],
      lone: null,
    });
  });
  it("leads Alumni with Copy emails for the exec board, Invite still in ... (#8922)", () => {
    const exec = { ...base, canCopyEmails: true };
    expect(directoryHeader({ ...exec, list: "alumni" })).toEqual({
      button: "copyEmails",
      more: ["myLink", "giveRoleToSeveral", "invite"],
      lone: null,
    });
    expect(directoryHeader({ ...exec, list: "actives" }).button).toBe("invite");
    expect(directoryHeader({ ...exec, list: "invited" }).button).toBeNull();
  });
  it("draws a one-item ... as that item's icon button", () => {
    expect(
      directoryHeader({
        list: "actives",
        canInvite: false,
        canGiveRole: false,
        canCopyEmails: false,
        hasMyLink: true,
      }),
    ).toEqual({ button: null, more: [], lone: "myLink" });
    expect(
      directoryHeader({
        list: "alumni",
        canInvite: false,
        canGiveRole: false,
        canCopyEmails: false,
        hasMyLink: false,
      }),
    ).toEqual({ button: null, more: [], lone: null });
  });
});

describe("directoryRowMenu (#7898 row 7)", () => {
  it("is Message and Roles, then Block after a separator", () => {
    expect(
      directoryRowMenu({
        self: false,
        canMessage: true,
        canSetRoles: true,
        blocked: false,
      }),
    ).toEqual(["message", "roles", "separator", "block"]);
  });
  it("offers Unblock for someone blocked, and no Roles to a member", () => {
    expect(
      directoryRowMenu({
        self: false,
        canMessage: false,
        canSetRoles: false,
        blocked: true,
      }),
    ).toEqual(["unblock"]);
  });
  it("never offers Message or Block on yourself", () => {
    expect(
      directoryRowMenu({
        self: true,
        canMessage: true,
        canSetRoles: true,
        blocked: false,
      }),
    ).toEqual(["roles"]);
  });
});

describe("Invited rows", () => {
  const now = new Date(2026, 10, 30, 12);
  const base: InvitedLineRow = {
    role: "New Member",
    email: "owen@example.edu",
    reusable: false,
    status: "pending",
    created_at: new Date(2026, 10, 30, 9).toISOString(),
    expires_at: new Date(2026, 11, 7, 9).toISOString(),
    invited_by_id: "me",
    invited_by_name: "Maya Kim",
    joined_name: null,
    joined_at: null,
    use_count: 0,
  };

  it("says a waiting invite's role, when it went and who sent it", () => {
    expect(invitedRowTitle(base)).toBe("owen@example.edu");
    expect(invitedRowLine(base, "me", now)).toBe(
      "As New Member · Sent today by you",
    );
    expect(invitedRowLine(base, "someone-else", now)).toBe(
      "As New Member · Sent today by Maya Kim",
    );
    expect(invitedRowStatus(base)).toBe("waiting");
  });

  it("names the other roles it gives after its own (#8315)", () => {
    expect(
      invitedRowLine({ ...base, extraRoles: ["Social Chair"] }, "me", now),
    ).toBe("As New Member, Social Chair · Sent today by you");
    expect(
      invitedRowLine(
        { ...base, role: "Everyone", extraRoles: ["Treasurer"] },
        "me",
        now,
      ),
    ).toBe("As Treasurer · Sent today by you");
  });

  it("counts a link's uses once someone joined with it", () => {
    const link = { ...base, reusable: true, email: null, use_count: 2 };
    expect(invitedRowTitle(link)).toBe("A link");
    expect(invitedRowLine(link, "me", now)).toBe(
      "As New Member · Used 2 times",
    );
    expect(invitedRowLine({ ...link, use_count: 0 }, "me", now)).toBe(
      "As New Member · Made today by you",
    );
  });

  it("names who joined, and when", () => {
    const joined = {
      ...base,
      status: "joined" as const,
      joined_name: "Grant Pruitt",
      joined_at: new Date(2026, 10, 28, 9).toISOString(),
      invited_by_id: "u2",
      invited_by_name: "Cole Hartman",
    };
    expect(invitedRowTitle(joined)).toBe("Grant Pruitt");
    expect(invitedRowLine(joined, "me", now)).toBe(
      "Joined Saturday, November 28 · Invited by Cole Hartman",
    );
    expect(invitedRowStatus(joined)).toBe("done");
  });

  it("dates a run-out by when it ran out", () => {
    const expired = {
      ...base,
      status: "expired" as const,
      expires_at: new Date(2026, 10, 22, 9).toISOString(),
    };
    expect(invitedRowLine(expired, "me", now)).toBe(
      "As New Member · Ran out Sunday, November 22",
    );
    expect(invitedRowStatus(expired)).toBe("excused");
  });
});

describe("giveRoleOutcome", () => {
  it("names already_held as held and keeps the rest", () => {
    expect(giveRoleOutcome({ outcome: "already_held" })).toBe("held");
    expect(giveRoleOutcome({ outcome: "refused" })).toBe("refused");
  });
});

describe("the sort in the address", () => {
  it("writes today's short value for a standing, and the rest as they are", () => {
    expect(sortAddressValue("points:desc")).toBe("points");
    expect(sortAddressValue("service:desc")).toBe("service");
    expect(sortAddressValue("office")).toBe("office");
  });
});

describe("memberCorrection", () => {
  const saved = { name: "Cole Hartman", year: 2026 };

  it("sends only what changed", () => {
    expect(
      memberCorrection(saved, { name: "Cole Hartman", year: "2027" }).patch,
    ).toEqual({ graduation_year: 2027 });
    expect(
      memberCorrection(saved, { name: " Cole Hartman ", year: "2026" }).patch,
    ).toEqual({});
  });

  it("refuses a blank name and a year the API won't take, in the shared words", () => {
    expect(memberCorrection(saved, { name: " ", year: "2026" })).toMatchObject({
      nameError: "Enter their name.",
      patch: null,
    });
    const late = memberCorrection(saved, {
      name: "Cole Hartman",
      year: "2150",
    });
    expect(late.patch).toBeNull();
    expect(late.yearError).toMatch(/between 1900 and 2100/);
  });

  it("a blank year clears it", () => {
    expect(
      memberCorrection(saved, { name: "Cole Hartman", year: "" }).patch,
    ).toEqual({ graduation_year: null });
  });
});
