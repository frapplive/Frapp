import { describe, expect, it } from "vitest";
import {
  isLockedOutOfChapter,
  isOutsideSpace,
  membershipsRead,
  onboardingMembership,
  owesWelcome,
  resolveAppGate,
  type AppGateInput,
} from "./app-gate";

const member = { chapter_id: "c1", has_completed_onboarding: true };

/** A member of one chapter, agreed to the Terms, with a role that grants. */
function settled(over: Partial<AppGateInput> = {}): AppGateInput {
  return {
    memberships: { data: [member], failed: false },
    activeChapterId: "c1",
    legal: { data: { required: false }, failed: false },
    permissions: { data: ["events:read"], failed: false },
    ...over,
  };
}

const unanswered = { data: undefined, failed: false };
const failedCold = { data: undefined, failed: true };

describe("membershipsRead", () => {
  const list = { data: [member], isError: false, fetchStatus: "idle" } as const;

  it("takes a list as it is, and one with somebody's chapter while it is read again", () => {
    expect(membershipsRead(list)).toEqual({ data: [member], failed: false });
    expect(
      membershipsRead({ ...list, isError: true, fetchStatus: "fetching" }),
    ).toEqual({ data: [member], failed: true });
    expect(membershipsRead({ ...list, data: [] }).data).toEqual([]);
  });

  it.each([
    ["is read again", { fetchStatus: "fetching" }, "hold"],
    ["waits for a connection to be", { fetchStatus: "paused" }, "hold"],
    ["couldn't be", { isError: true }, "failed"],
  ] as const)(
    "sends no one away on a list of none that %s",
    (_, now, verdict) => {
      const memberships = membershipsRead({ ...list, data: [], ...now });
      expect(resolveAppGate(settled({ memberships }))).toBe(verdict);
    },
  );
});

describe("resolveAppGate", () => {
  it("opens for a member who owes nothing", () => {
    expect(resolveAppGate(settled())).toBe("open");
  });

  it("holds until every read it depends on has answered", () => {
    expect(resolveAppGate(settled({ memberships: unanswered }))).toBe("hold");
    expect(resolveAppGate(settled({ legal: unanswered }))).toBe("hold");
    expect(resolveAppGate(settled({ permissions: unanswered }))).toBe("hold");
  });

  it("says a read failed only when there is no answer to go on", () => {
    expect(resolveAppGate(settled({ memberships: failedCold }))).toBe("failed");
    expect(resolveAppGate(settled({ legal: failedCold }))).toBe("failed");
    expect(resolveAppGate(settled({ permissions: failedCold }))).toBe("failed");
    // A refetch that fails keeps the last answer, which still decides.
    expect(
      resolveAppGate(
        settled({
          memberships: { data: [member], failed: true },
          legal: { data: { required: false }, failed: true },
          permissions: { data: ["events:read"], failed: true },
        }),
      ),
    ).toBe("open");
  });

  it("sends an account in no chapter to join or found one", () => {
    expect(
      resolveAppGate(settled({ memberships: { data: [], failed: false } })),
    ).toBe("no-chapter");
  });

  it("asks for the Terms before anything a member reads", () => {
    const input = settled({
      legal: { data: { required: true }, failed: false },
    });
    expect(resolveAppGate(input)).toBe("terms");
    // Even with the permissions still loading, or the welcome owed.
    expect(resolveAppGate({ ...input, permissions: unanswered })).toBe("terms");
    expect(
      resolveAppGate({
        ...input,
        memberships: {
          data: [{ chapter_id: "c1", has_completed_onboarding: false }],
          failed: false,
        },
      }),
    ).toBe("terms");
  });

  it("asks which chapter when several are joined and none is chosen", () => {
    const unchosen = settled({
      activeChapterId: null,
      memberships: {
        data: [member, { chapter_id: "c2", has_completed_onboarding: true }],
        failed: false,
      },
      // Off until a chapter is chosen, so it has not answered.
      permissions: unanswered,
    });
    expect(resolveAppGate(unchosen)).toBe("choose-chapter");
    // While the kept choice is still being read, or the only chapter is
    // being opened, nobody is asked.
    expect(resolveAppGate({ ...unchosen, chapterSettling: true })).toBe("hold");
    // The Terms still come first.
    expect(
      resolveAppGate({
        ...unchosen,
        legal: { data: { required: true }, failed: false },
      }),
    ).toBe("terms");
  });

  it("locks out a member whose roles grant nothing in their only chapter", () => {
    const locked = settled({ permissions: { data: [], failed: false } });
    expect(resolveAppGate(locked)).toBe("no-access");
    // In a second chapter the shell is where they switch.
    expect(
      resolveAppGate({
        ...locked,
        memberships: {
          data: [member, { chapter_id: "c2", has_completed_onboarding: true }],
          failed: false,
        },
      }),
    ).toBe("open");
    // An officer looking as a role that holds nothing is not locked out.
    expect(resolveAppGate({ ...locked, previewingRole: true })).toBe("open");
  });

  it("sends a member who never finished joining to the welcome", () => {
    const joining = settled({
      memberships: {
        data: [{ chapter_id: "c1", has_completed_onboarding: false }],
        failed: false,
      },
    });
    expect(resolveAppGate(joining)).toBe("welcome");
    expect(resolveAppGate({ ...joining, welcomeQuiet: true })).toBe("open");
    // Locked out comes first: they could never finish it.
    expect(
      resolveAppGate({
        ...joining,
        permissions: { data: [], failed: false },
      }),
    ).toBe("no-access");
  });

  it("asks a set-up member for their real name once, after joining's welcome (#8209)", () => {
    const owes = { data: true, failed: false };
    expect(resolveAppGate(settled({ realNameOwed: owes }))).toBe("real-name");
    expect(
      resolveAppGate(settled({ realNameOwed: { data: false, failed: false } })),
    ).toBe("open");
    // Holds for the read, and lets a failed one through.
    expect(resolveAppGate(settled({ realNameOwed: unanswered }))).toBe("hold");
    expect(resolveAppGate(settled({ realNameOwed: failedCold }))).toBe("open");
    // Left out, it never asks; Settings stays reachable.
    expect(resolveAppGate(settled())).toBe("open");
    expect(
      resolveAppGate(settled({ realNameOwed: owes, welcomeQuiet: true })),
    ).toBe("open");
    // Joining's welcome asks it already.
    expect(
      resolveAppGate(
        settled({
          realNameOwed: owes,
          memberships: {
            data: [{ chapter_id: "c1", has_completed_onboarding: false }],
            failed: false,
          },
        }),
      ),
    ).toBe("welcome");
  });

  it("turns a page away from a space that does not serve it, last", () => {
    expect(resolveAppGate(settled({ outsideSpace: true }))).toBe("elsewhere");
    expect(
      resolveAppGate(
        settled({
          outsideSpace: true,
          legal: { data: { required: true }, failed: false },
        }),
      ),
    ).toBe("terms");
  });
});

describe("isLockedOutOfChapter", () => {
  it("holds only on an answer, and only in an only chapter", () => {
    expect(isLockedOutOfChapter([], 1)).toBe(true);
    expect(isLockedOutOfChapter(undefined, 1)).toBe(false);
    expect(isLockedOutOfChapter(null, 1)).toBe(false);
    expect(isLockedOutOfChapter(["x"], 1)).toBe(false);
    expect(isLockedOutOfChapter([], 2)).toBe(false);
    expect(isLockedOutOfChapter([], 0)).toBe(false);
  });
});

describe("the welcome rule's membership", () => {
  const rows = [
    { chapter_id: "c1", has_completed_onboarding: true },
    { chapter_id: "c2", has_completed_onboarding: false },
  ];

  it("is the active chapter's", () => {
    expect(onboardingMembership(rows, "c2")).toBe(rows[1]);
    expect(owesWelcome(rows, "c2")).toBe(true);
    expect(owesWelcome(rows, "c1")).toBe(false);
    expect(owesWelcome(rows, "gone")).toBe(false);
  });

  it("is the only one while no chapter is chosen, and none among several", () => {
    expect(owesWelcome([rows[1]!], null)).toBe(true);
    expect(onboardingMembership(rows, null)).toBeNull();
    expect(owesWelcome(rows, null)).toBe(false);
  });

  it("reads a missing flag as finished", () => {
    expect(owesWelcome([{ chapter_id: "c1" }], "c1")).toBe(false);
  });
});

describe("isOutsideSpace", () => {
  const lists = {
    councilRoutes: ["/messages", "/settings"],
    councilOnlyRoutes: ["/chapters"],
  };

  it("serves a council only the routes on its list, and what is under them", () => {
    const council = { kind: "council" as const, ...lists };
    expect(isOutsideSpace({ ...council, pathname: "/messages" })).toBe(false);
    expect(isOutsideSpace({ ...council, pathname: "/settings/roles" })).toBe(
      false,
    );
    expect(isOutsideSpace({ ...council, pathname: "/calendar" })).toBe(true);
    expect(isOutsideSpace({ ...council, pathname: "/messages-old" })).toBe(
      true,
    );
  });

  it("serves a chapter everything but a council's own routes", () => {
    const chapter = { kind: "chapter" as const, ...lists };
    expect(isOutsideSpace({ ...chapter, pathname: "/calendar" })).toBe(false);
    expect(isOutsideSpace({ ...chapter, pathname: "/chapters" })).toBe(true);
  });

  it("refuses nothing until the space's kind is known", () => {
    expect(
      isOutsideSpace({ kind: undefined, pathname: "/chapters", ...lists }),
    ).toBe(false);
    expect(isOutsideSpace({ kind: "council", pathname: null, ...lists })).toBe(
      false,
    );
  });
});
