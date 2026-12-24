import { describe, expect, it } from "vitest";
import { pointsCountOf } from "@repo/validation";
import { pointWordsOf } from "./use-point-words";
import {
  ADJUST_WORDS,
  POINTS_LEDGER_WORDS,
  adjustDraftUnmet,
  adjustMemberOptions,
  changedAdjustDraft,
  ledgerAccess,
  ledgerEmptyLine,
  ledgerLines,
  ledgerMemberOptions,
  ledgerTitle,
  olderLedgerCursor,
  proofUrlOf,
  reviewedEntries,
  reviewedEntryMeta,
  serviceMemberOptions,
  cardOffersReview,
  ledgerExportRows,
  pendingEntries,
  type AdjustDraft,
} from "./points-tools";

const POINTS = { point: "point", points: "points" };
const MERITS = { point: "merit", points: "merits" };
const ANY = { category: "ALL", member: "ALL", show: "ALL" } as const;

describe("the chapter's word for a point", () => {
  it("reads it from the member view, the default until read", () => {
    expect(pointWordsOf(undefined)).toEqual(POINTS);
    expect(
      pointWordsOf({
        org_archetype: "ifc",
        vocabulary: { point: "merit", points: "merits" },
      }),
    ).toEqual(MERITS);
  });
  it("counts in it", () => {
    expect(pointsCountOf(1, POINTS)).toBe("1 point");
    expect(pointsCountOf(-1, MERITS)).toBe("-1 merit");
    expect(pointsCountOf(1200, MERITS)).toBe("1,200 merits");
  });
  it("names the ledger and Adjust in it", () => {
    expect(ledgerTitle(POINTS)).toBe("Points ledger");
    expect(ledgerTitle(MERITS)).toBe("Merits ledger");
    expect(POINTS_LEDGER_WORDS.adjust(POINTS)).toBe("Adjust points");
    expect(POINTS_LEDGER_WORDS.adjust(MERITS)).toBe("Adjust merits");
  });
});

describe("the points ledger", () => {
  it("follows today's gates", () => {
    expect(ledgerAccess(["points:view_all"])).toEqual({
      canView: true,
      canAdjust: false,
    });
    expect(ledgerAccess(["points:adjust"]).canAdjust).toBe(true);
    expect(ledgerAccess(undefined)).toEqual({
      canView: false,
      canAdjust: false,
    });
  });

  it("pages back from the oldest time on a full page, verbatim", () => {
    const rows = [
      { created_at: "2026-12-01T00:00:00.123456+00:00" },
      { created_at: "2026-11-30T00:00:00.654321+00:00" },
    ];
    expect(olderLedgerCursor(rows, 2)).toBe("2026-11-30T00:00:00.654321+00:00");
    expect(olderLedgerCursor(rows, 3)).toBeUndefined();
    expect(olderLedgerCursor([{ created_at: "" }], 1)).toBeUndefined();
  });

  it("draws a row per transaction, naming a gone member by id", () => {
    const lines = ledgerLines(
      [
        {
          id: "t1",
          user_id: "u1",
          amount: -5,
          category: "FINE",
          description: "Missed chapter",
          metadata: { flagged: true },
        },
        { id: "t2", user_id: "u-gone", amount: 3 },
        { amount: 1 },
      ],
      (id) => (id === "u1" ? "Alex Rivera" : null),
      MERITS,
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      name: "Alex Rivera",
      amount: "-5",
      negative: true,
      flagged: true,
    });
    expect(lines[0]!.meta).toContain("Missed chapter");
    expect(lines[0]!.spoken).toContain("minus 5 merits");
    expect(lines[1]).toMatchObject({
      name: "u-gone",
      amount: "+3",
      flagged: false,
    });
  });

  it("lists every member by name, then one the filter names who left", () => {
    const options = ledgerMemberOptions(
      { b: {}, a: {} },
      (id) => (id === "a" ? "Avery" : "Blake"),
      "c",
    );
    expect(options.map((option) => option.value)).toEqual([
      "ALL",
      "a",
      "b",
      "c",
    ]);
  });

  it("says why a page is empty", () => {
    expect(ledgerEmptyLine(ANY, true, POINTS).line).toBe(
      POINTS_LEDGER_WORDS.noneOlder,
    );
    expect(
      ledgerEmptyLine({ ...ANY, show: "FLAGGED" }, false, POINTS).line,
    ).toBe("Nothing flagged.");
    expect(ledgerEmptyLine(ANY, false, MERITS).line).toBe(
      "No merits have been recorded yet.",
    );
    expect(ledgerEmptyLine({ ...ANY, member: "u1" }, false, POINTS)).toEqual({
      line: POINTS_LEDGER_WORDS.noneMatch,
      clears: true,
    });
  });
});

describe("Adjust points", () => {
  const members = adjustMemberOptions(
    [
      { user_id: "me", display_name: "Me" },
      { user_id: "u1", display_name: "Sam Lee", email: "sam1@example.com" },
      { user_id: "u2", display_name: "Sam Lee", email: "sam2@example.com" },
      { user_id: "u3", display_name: "Avery" },
    ],
    "me",
  );

  it("leaves the officer out and tells same names apart by email", () => {
    expect(members.map((option) => option.label)).toEqual([
      "Avery",
      "Sam Lee (sam1@example.com)",
      "Sam Lee (sam2@example.com)",
    ]);
  });

  it("checks the adjustment as the API's DTO does", () => {
    const draft = {
      member: "u3",
      amount: "10",
      category: "MANUAL" as const,
      reason: "Hosted rush",
    };
    expect(adjustDraftUnmet(draft, members, POINTS)).toBeNull();
    expect(adjustDraftUnmet({ ...draft, member: "" }, members, POINTS)).toBe(
      ADJUST_WORDS.unmetMember,
    );
    expect(
      adjustDraftUnmet({ ...draft, member: "gone" }, members, POINTS),
    ).toBe(ADJUST_WORDS.memberGone);
    expect(adjustDraftUnmet({ ...draft, amount: "0" }, members, POINTS)).toBe(
      ADJUST_WORDS.unmetAmount,
    );
    expect(adjustDraftUnmet({ ...draft, amount: "1.5" }, members, POINTS)).toBe(
      ADJUST_WORDS.unmetAmount,
    );
    expect(
      adjustDraftUnmet({ ...draft, amount: "-5" }, members, POINTS),
    ).toBeNull();
    expect(
      adjustDraftUnmet({ ...draft, amount: "100001" }, members, MERITS),
    ).toBe("Over 100,000 merits");
    expect(
      adjustDraftUnmet({ ...draft, reason: "short" }, members, POINTS),
    ).toBe(ADJUST_WORDS.unmetReason);
  });
});

describe("service history", () => {
  const data = [
    {
      id: "e1",
      user_id: "u1",
      date: "2026-11-01",
      status: "APPROVED",
      duration_minutes: 60,
      awarded_points: 2,
    },
    {
      id: "e2",
      user_id: "u2",
      date: "2026-11-20",
      status: "REJECTED",
      duration_minutes: 30,
      review_comment: "No proof",
    },
    {
      id: "e3",
      user_id: "u1",
      date: "2026-11-25",
      status: "PENDING",
      duration_minutes: 30,
    },
    { id: "e4", date: "2026-11-25", status: "APPROVED" },
  ];

  it("keeps the reviewed entries, newest day first", () => {
    const entries = reviewedEntries(data);
    expect(entries.map((entry) => entry.id)).toEqual(["e2", "e1"]);
    expect(entries[0]).toMatchObject({
      awarded: null,
      reviewComment: "No proof",
    });
    expect(entries[1]!.awarded).toBe(2);
  });

  it("offers only members with a reviewed entry", () => {
    const options = serviceMemberOptions(reviewedEntries(data), () => null);
    expect(options.map((option) => option.value)).toEqual(["ALL", "u1", "u2"]);
  });

  it("says what an approval earned in the chapter's word", () => {
    const [, approved] = reviewedEntries(data);
    expect(reviewedEntryMeta(approved!, MERITS)).toContain("2 merits");
    expect(reviewedEntryMeta({ ...approved!, awarded: 0 }, MERITS)).toContain(
      "No merits",
    );
  });

  it("reads the proof link", () => {
    expect(proofUrlOf({ url: "https://storage.example/p" })).toBe(
      "https://storage.example/p",
    );
    expect(proofUrlOf({ url: "" })).toBeNull();
    expect(proofUrlOf(null)).toBeNull();
  });
});

describe("Waiting for review's model (#7897 row 12)", () => {
  const rows = [
    {
      id: "a",
      user_id: "u1",
      date: "2026-11-20",
      status: "PENDING",
      duration_minutes: 60,
    },
    {
      id: "b",
      user_id: "u2",
      date: "2026-11-10",
      status: "PENDING",
      duration_minutes: 30,
    },
    {
      id: "c",
      user_id: "me",
      date: "2026-11-01",
      status: "PENDING",
      duration_minutes: 30,
    },
    {
      id: "d",
      user_id: "u1",
      date: "2026-11-02",
      status: "APPROVED",
      duration_minutes: 30,
    },
  ];

  it("keeps only someone else's waiting entries, the longest waiting first", () => {
    expect(pendingEntries(rows, "me").map((entry) => entry.id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("offers Review on a chat card only to an approver, on someone else's waiting entry", () => {
    const approver = ["service:approve"];
    expect(cardOffersReview("PENDING", "u1", "me", approver)).toBe(true);
    expect(cardOffersReview("PENDING", "me", "me", approver)).toBe(false);
    expect(cardOffersReview("APPROVED", "u1", "me", approver)).toBe(false);
    expect(cardOffersReview("PENDING", "u1", "me", ["service:log"])).toBe(
      false,
    );
  });
});

describe("ledgerExportRows (#7897 row 13)", () => {
  it("writes today's columns, a gone member by id and Time as sent", () => {
    expect(
      ledgerExportRows(
        [
          {
            id: "t1",
            user_id: "u1",
            amount: -5,
            category: "FINE",
            description: "Missed chapter",
            metadata: { flagged: true },
            created_at: "2026-11-30T21:12:00.000Z",
          },
          { id: "t2", user_id: "gone", amount: 10, category: "MANUAL" },
        ],
        (id) => (id === "u1" ? "Alex Rivera" : null),
      ),
    ).toEqual([
      {
        Member: "Alex Rivera",
        Amount: "-5",
        Category: "Fine",
        Reason: "Missed chapter",
        Flagged: "Yes",
        Time: "2026-11-30T21:12:00.000Z",
      },
      {
        Member: "gone",
        Amount: "10",
        Category: expect.any(String),
        Reason: "",
        Flagged: "",
        Time: "",
      },
    ]);
  });
});

describe("changedAdjustDraft (#8589)", () => {
  const draft: AdjustDraft = {
    member: "u1",
    amount: "10",
    category: "MANUAL",
    reason: "",
  };
  const fine = changedAdjustDraft(draft, { category: "FINE" });

  it("puts the minus in the box under Fine, picked or typed", () => {
    expect(fine.amount).toBe("-10");
    expect(changedAdjustDraft(fine, { amount: "" }).amount).toBe("");
    expect(changedAdjustDraft(fine, { amount: "5" }).amount).toBe("-5");
    expect(changedAdjustDraft(fine, { amount: "-5" }).amount).toBe("-5");
    expect(changedAdjustDraft(fine, { reason: "Late" }).amount).toBe("-10");
  });

  it("drops it going back to Adjustment, where a minus typed stays", () => {
    expect(changedAdjustDraft(fine, { category: "MANUAL" }).amount).toBe("10");
    expect(changedAdjustDraft(draft, { amount: "-5" }).amount).toBe("-5");
  });
});
