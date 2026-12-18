import { describe, expect, it } from "vitest";
import { resolveAppGate, type AppGateInput } from "./app-gate";
import type { SignedInDevice } from "./signed-in-devices";
import { WELCOME_BACK_WORDS } from "@repo/validation";
import {
  awaySince,
  catchUpRows,
  daysAway,
  HELD_ACCOUNTS_MAX,
  isLongAway,
  newFacesSince,
  otherSignedInPhone,
  readHeldAccounts,
  whatCameWithYou,
  welcomeBackDecision,
  withHeldAccount,
} from "./welcome-back";

const now = new Date(2026, 11, 16, 15, 0);
const hoursAgo = (hours: number) =>
  new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
const daysAgo = (days: number) => hoursAgo(days * 24);

function device(over: Partial<SignedInDevice>): SignedInDevice {
  return {
    session_id: "s",
    app: "mobile",
    platform: "ios",
    label: "iPhone 17",
    current: false,
    signed_in_at: null,
    last_seen_at: null,
    ...over,
  };
}

const newPhone = device({
  session_id: "new",
  current: true,
  signed_in_at: hoursAgo(0.1),
  last_seen_at: hoursAgo(0),
});
const oldPhone = device({
  session_id: "old",
  label: "iPhone 13",
  signed_in_at: daysAgo(400),
  last_seen_at: daysAgo(41),
});

const decide = (
  over: Partial<Parameters<typeof welcomeBackDecision>[0]> = {},
) =>
  welcomeBackDecision({
    held: [],
    userId: "u1",
    devices: [newPhone, oldPhone],
    devicesFailed: false,
    chapterCreatedAt: daysAgo(900),
    now,
    ...over,
  });

const member = { chapter_id: "c1", has_completed_onboarding: true };
function gate(over: Partial<AppGateInput>) {
  return resolveAppGate({
    memberships: { data: [member], failed: false },
    activeChapterId: "c1",
    legal: { data: { required: false }, failed: false },
    permissions: { data: ["events:read"], failed: false },
    ...over,
  });
}

describe("the held-accounts memory (#6564)", () => {
  it("reads leniently and adds without repeats, capped", () => {
    expect(readHeldAccounts(null)).toEqual([]);
    expect(readHeldAccounts("nope")).toEqual([]);
    expect(readHeldAccounts('["a", 3, ""]')).toEqual(["a"]);
    expect(withHeldAccount(["a", "b"], "a")).toEqual(["b", "a"]);
    const many = Array.from({ length: HELD_ACCOUNTS_MAX }, (_, i) => `u${i}`);
    const next = withHeldAccount(many, "new");
    expect(next).toHaveLength(HELD_ACCOUNTS_MAX);
    expect(next.at(-1)).toBe("new");
    expect(next).not.toContain("u0");
  });
});

describe("welcomeBackDecision and the gate (#6564)", () => {
  it("a returning member on a new install gets Welcome back", () => {
    const decision = decide();
    expect(decision).toEqual({ gate: "due", remember: false });
    expect(gate({ welcomeBack: decision.gate })).toBe("welcome-back");
  });

  it("the same install again goes straight in", () => {
    const decision = decide({ held: ["u1"] });
    expect(decision.gate).toBe("not-due");
    expect(gate({ welcomeBack: decision.gate })).toBe("open");
  });

  it("a brand-new member gets joining's welcome, not Welcome back", () => {
    // Joining's welcome comes first whatever the device says…
    expect(
      gate({
        memberships: {
          data: [{ chapter_id: "c1", has_completed_onboarding: false }],
          failed: false,
        },
        welcomeBack: "due",
      }),
    ).toBe("welcome");
    // …and walking it marks the account held, so nothing follows it.
    expect(decide({ held: ["u1"] }).gate).toBe("not-due");
  });

  it("a chapter founded on this sign-in is no return", () => {
    expect(decide({ chapterCreatedAt: hoursAgo(0.05) })).toEqual({
      gate: "not-due",
      remember: true,
    });
  });

  it("two chapters: the choice comes first, then Welcome back for the chosen one", () => {
    const two = {
      data: [member, { chapter_id: "c2", has_completed_onboarding: true }],
      failed: false,
    };
    expect(
      gate({ memberships: two, activeChapterId: null, welcomeBack: "due" }),
    ).toBe("choose-chapter");
    expect(
      gate({ memberships: two, activeChapterId: "c2", welcomeBack: "due" }),
    ).toBe("welcome-back");
  });

  it("an install that held the account before this shipped is marked, silently", () => {
    const old = { ...newPhone, signed_in_at: daysAgo(30) };
    expect(decide({ devices: [old, oldPhone] })).toEqual({
      gate: "not-due",
      remember: true,
    });
    const unknown = { ...newPhone, signed_in_at: null };
    expect(decide({ devices: [unknown] }).remember).toBe(true);
  });

  it("holds while the memory, the viewer or the devices are unread", () => {
    expect(decide({ held: undefined }).gate).toBe("deciding");
    expect(decide({ userId: null }).gate).toBe("deciding");
    expect(decide({ devices: undefined }).gate).toBe("deciding");
    expect(gate({ welcomeBack: "deciding" })).toBe("hold");
  });

  it("never holds the app on a failed devices read, and asks again later", () => {
    expect(decide({ devices: undefined, devicesFailed: true })).toEqual({
      gate: "not-due",
      remember: false,
      gaveUp: true,
    });
  });

  it("never holds the app when the viewer's own read fails (#6564 review)", () => {
    const decision = decide({ userId: null, userFailed: true });
    expect(decision).toEqual({
      gate: "not-due",
      remember: false,
      gaveUp: true,
    });
    expect(gate({ welcomeBack: decision.gate })).toBe("open");
  });

  it("stops waiting on any read once the wait is over (#6564 review)", () => {
    for (const over of [
      { held: undefined },
      { userId: null },
      { devices: undefined },
    ]) {
      const decision = decide({ ...over, waited: true });
      expect(decision).toEqual({
        gate: "not-due",
        remember: false,
        gaveUp: true,
      });
      expect(gate({ welcomeBack: decision.gate })).toBe("open");
    }
    // An answer already in hand is kept, the wait aside.
    expect(decide({ waited: true }).gate).toBe("due");
  });

  it("leaves Settings alone, as joining's welcome does", () => {
    expect(gate({ welcomeBack: "due", welcomeQuiet: true })).toBe("open");
  });
});

describe("how long away (#6564)", () => {
  it("is the newest use of any other device", () => {
    const laptop = device({ app: "web", last_seen_at: daysAgo(45) });
    const since = awaySince([newPhone, oldPhone, laptop]);
    expect(since).toBe(oldPhone.last_seen_at);
    const days = daysAway(since, now);
    expect(days).toBe(41);
    expect(isLongAway(days)).toBe(true);
  });

  it("has no answer with no other device, and 29 days is not long", () => {
    expect(daysAway(awaySince([newPhone]), now)).toBeNull();
    expect(isLongAway(null)).toBe(false);
    expect(isLongAway(29)).toBe(false);
  });

  it("counts the faces that joined since, never the viewer", () => {
    const members = [
      { id: "me", joined_at: daysAgo(1) },
      { id: "a", joined_at: daysAgo(10) },
      { id: "b", joined_at: daysAgo(50) },
      { id: "c", joined_at: null },
    ];
    expect(newFacesSince(members, daysAgo(41), "me")).toBe(1);
    expect(newFacesSince(members, null, "me")).toBe(0);
  });
});

describe("what came with you (#6564)", () => {
  it("leaves out what has nothing in it", () => {
    expect(
      whatCameWithYou({
        name: "Jordan Reyes",
        photo: "p.jpg",
        channelCount: 12,
        hasSettings: true,
      }),
    ).toEqual(["profile", "channels", "settings"]);
    expect(
      whatCameWithYou({
        name: "Jordan",
        photo: null,
        channelCount: 0,
        hasSettings: false,
      }),
    ).toEqual(["photo-less-profile"]);
    expect(
      whatCameWithYou({
        name: " ",
        photo: null,
        channelCount: 0,
        hasSettings: false,
      }),
    ).toEqual([]);
  });

  it("is said as one sentence, not chips (Paul, 2026-12-18)", () => {
    expect(
      WELCOME_BACK_WORDS.cameWithYou(["profile", "channels", "settings"]),
    ).toBe("Your name and photo, your channels and your settings came with you.");
    expect(WELCOME_BACK_WORDS.cameWithYou(["photo-less-profile"])).toBe(
      "Your name came with you.",
    );
    expect(WELCOME_BACK_WORDS.cameWithYou([])).toBeNull();
  });
});

describe("the long-away card (#6564)", () => {
  const inDays = (days: number) =>
    new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();

  it("counts announcements, this week's events and the viewer's open tasks", () => {
    const rows = catchUpRows({
      announcements: { unread: 6, latest: "Formal tickets" },
      events: [
        { id: "e1", name: "Chapter", start_time: inDays(4) },
        { id: "e2", name: "Formal", start_time: inDays(6) },
        { id: "e3", name: "Later", start_time: inDays(9) },
        { id: "e4", name: "Past", start_time: inDays(-1) },
      ],
      tasks: [
        {
          id: "t1",
          title: "Dues",
          assignee_id: "u1",
          status: "TODO",
          due_date: "2026-12-18",
        },
        {
          id: "t2",
          title: "Done",
          assignee_id: "u1",
          status: "COMPLETED",
          due_date: "2026-12-17",
        },
        {
          id: "t3",
          title: "Theirs",
          assignee_id: "u2",
          status: "TODO",
          due_date: "2026-12-17",
        },
      ],
      viewerUserId: "u1",
      now,
    });
    expect(rows.map((row) => row.kind)).toEqual([
      "announcements",
      "events",
      "tasks",
    ]);
    expect(rows[0]).toEqual({
      kind: "announcements",
      count: 6,
      latest: "Formal tickets",
    });
    expect(rows[1]).toMatchObject({ kind: "events", count: 2 });
    expect((rows[1] as { next: string }).next.startsWith("Chapter · ")).toBe(
      true,
    );
    expect(rows[2]).toEqual({ kind: "tasks", count: 1, due: "Due Friday" });
  });

  it("omits a row with nothing in it", () => {
    expect(
      catchUpRows({
        announcements: { unread: 0, latest: "Old" },
        events: [],
        tasks: [],
        viewerUserId: "u1",
        now,
      }),
    ).toEqual([]);
  });
});

describe("the other phone still signed in (#6564)", () => {
  it("is the most recently used phone that isn't this one", () => {
    const older = device({
      session_id: "older",
      label: "iPhone 11",
      last_seen_at: daysAgo(200),
    });
    const laptop = device({
      app: "web",
      label: "Chrome on Windows",
      last_seen_at: daysAgo(1),
    });
    expect(otherSignedInPhone([newPhone, older, oldPhone, laptop])?.label).toBe(
      "iPhone 13",
    );
    expect(otherSignedInPhone([newPhone, laptop])).toBeNull();
  });
});
