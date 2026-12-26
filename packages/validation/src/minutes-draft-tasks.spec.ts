import { describe, expect, it } from "vitest";
import {
  MINUTES_MESSAGES_PER_POST_MAX,
  type MeetingActionItem,
} from "./meetings";
import {
  MINUTES_DRAFT_COPY,
  actionItemWhoLabel,
  actionItemWhoOf,
  minutesDraftTasksOf,
  toggleActionItemWho,
  withActionItemWho,
  withTellMessage,
  withTellRecipient,
  withoutTell,
} from "./minutes-draft-tasks";

const TESS = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";
const MAYA = "33333333-3333-4333-8333-333333333333";
const NAMES: Record<string, string> = {
  [TESS]: "Tess Vaughn",
  [SAM]: "Sam Whitlock",
  [MAYA]: "Maya Kim",
};
const nameOf = (id: string) => NAMES[id] ?? "Unknown";

const item = (patch: Partial<MeetingActionItem>): MeetingActionItem => ({
  text: "Book the hall",
  owner_user_id: null,
  due_date: null,
  ...patch,
});

describe("who an action item is for", () => {
  it("reads one member, several, everyone invited, or nobody", () => {
    expect(actionItemWhoOf(item({ owner_user_id: TESS }))).toEqual({
      kind: "people",
      userIds: [TESS],
    });
    expect(actionItemWhoOf(item({ assignee_ids: [TESS, SAM] }))).toEqual({
      kind: "people",
      userIds: [TESS, SAM],
    });
    expect(actionItemWhoOf(item({ audience: "invited" }))).toEqual({
      kind: "invited",
    });
    expect(actionItemWhoOf(item({}))).toEqual({ kind: "nobody" });
  });

  it("writes every who-field, so no old answer stays beside a new one", () => {
    const several = item({ assignee_ids: [TESS, SAM] });
    expect(
      withActionItemWho(several, { kind: "people", userIds: [MAYA] }),
    ).toMatchObject({
      owner_user_id: MAYA,
      assignee_ids: null,
      audience: null,
    });
    expect(
      withActionItemWho(item({ owner_user_id: TESS }), { kind: "invited" }),
    ).toMatchObject({
      owner_user_id: null,
      assignee_ids: null,
      audience: "invited",
    });
    expect(
      withActionItemWho(item({ audience: "invited" }), {
        kind: "people",
        userIds: [TESS, SAM],
      }),
    ).toMatchObject({
      owner_user_id: null,
      assignee_ids: [TESS, SAM],
      audience: null,
    });
    expect(withActionItemWho(several, { kind: "nobody" })).toMatchObject({
      owner_user_id: null,
      assignee_ids: null,
      audience: null,
    });
  });

  it("ticks people in and out, and everyone invited stands alone", () => {
    let who = toggleActionItemWho(
      { kind: "nobody" },
      { kind: "person", userId: TESS },
      true,
    );
    who = toggleActionItemWho(who, { kind: "person", userId: SAM }, true);
    expect(who).toEqual({ kind: "people", userIds: [TESS, SAM] });
    const everyone = toggleActionItemWho(who, { kind: "invited" }, true);
    expect(everyone).toEqual({ kind: "invited" });
    expect(
      toggleActionItemWho(everyone, { kind: "person", userId: MAYA }, true),
    ).toEqual({ kind: "people", userIds: [MAYA] });
    expect(
      toggleActionItemWho(
        { kind: "people", userIds: [TESS] },
        { kind: "person", userId: TESS },
        false,
      ),
    ).toEqual({ kind: "nobody" });
  });

  it("words the chip by name, or Everyone invited", () => {
    expect(
      actionItemWhoLabel({ kind: "people", userIds: [TESS] }, nameOf),
    ).toBe("Tess Vaughn");
    expect(
      actionItemWhoLabel(
        { kind: "people", userIds: [TESS, SAM, MAYA] },
        nameOf,
      ),
    ).toBe("Tess Vaughn, Sam Whitlock and Maya Kim");
    expect(actionItemWhoLabel({ kind: "invited" }, nameOf)).toBe(
      MINUTES_DRAFT_COPY.everyoneInvited,
    );
    expect(actionItemWhoLabel({ kind: "nobody" }, nameOf)).toBeNull();
  });
});

describe("a draft's tasks", () => {
  it("lists every one in the minutes' order, a card just added too, and counts who still needs someone", () => {
    const { tasks, waiting } = minutesDraftTasksOf(
      [
        item({ text: "Ask the university about a washer" }),
        item({
          text: "Send the housing form",
          owner_user_id: TESS,
          due_date: "2026-11-30",
        }),
        item({ text: "" }),
        item({ text: "Submit your housing form", audience: "invited" }),
        item({ text: "Bring two tables", assignee_ids: [SAM, MAYA] }),
      ],
      nameOf,
      null,
    );
    expect(tasks.map((row) => [row.index, row.whoLabel])).toEqual([
      [0, null],
      [1, "Tess Vaughn"],
      [2, null],
      [3, "Everyone invited"],
      [4, "Sam Whitlock and Maya Kim"],
    ]);
    expect(tasks[1]?.due).toBe("2026-11-30");
    expect(tasks[0]?.due).toBeNull();
    // The blank card isn't a task yet, so nobody is missing from it.
    expect(waiting).toEqual({ tell: 0, tasks: 1 });
    expect(MINUTES_DRAFT_COPY.needSomeone(waiting.tasks)).toBe(
      "1 needs someone",
    );
  });
});

describe("a draft's To tell (#7531)", () => {
  const CHANNEL = "44444444-4444-4444-8444-444444444444";
  const tell = (patch: Partial<NonNullable<MeetingActionItem["tell"]>>) =>
    item({
      text: "Tell Tess the retreat moved",
      tell: {
        message: "The retreat moved to Saturday.",
        to_user_id: null,
        to_channel_id: null,
        ...patch,
      },
    });

  it("lists the items that only tell someone apart from the tasks, one with nobody picked waiting for someone", () => {
    const tasks = minutesDraftTasksOf(
      [
        item({ text: "Book the bus", owner_user_id: SAM }),
        tell({ to_user_id: TESS }),
        tell({ to_channel_id: CHANNEL }),
        tell({}),
      ],
      nameOf,
      SAM,
    );
    expect(tasks.waiting).toEqual({ tell: 1, tasks: 0 });
    expect(tasks.tasks.map((row) => row.index)).toEqual([0]);
    expect(tasks.tell).toEqual([
      {
        index: 1,
        message: "The retreat moved to Saturday.",
        to: { kind: "member", userId: TESS },
        toLabel: "Tess Vaughn",
      },
      {
        index: 2,
        message: "The retreat moved to Saturday.",
        to: { kind: "channel", channelId: CHANNEL },
        toLabel: null,
      },
      {
        index: 3,
        message: "The retreat moved to Saturday.",
        to: { kind: "open" },
        toLabel: null,
      },
    ]);
  });

  it("lists a tell to the viewer as a task, since the post never sends their own news", () => {
    const tasks = minutesDraftTasksOf(
      [tell({ to_user_id: TESS }), tell({ to_user_id: SAM })],
      nameOf,
      TESS,
    );
    expect(tasks.tell.map((row) => row.index)).toEqual([1]);
    expect(tasks.tasks.map((row) => row.index)).toEqual([0]);
  });

  it("lists a conversation's tell under To tell while the viewer isn't known yet", () => {
    const tasks = minutesDraftTasksOf(
      [tell({ to_channel_id: CHANNEL })],
      nameOf,
      null,
    );
    expect(tasks.tell.map((row) => row.index)).toEqual([0]);
  });

  it("keeps a tell whose message is cleared where it is, waiting for nobody", () => {
    const tasks = minutesDraftTasksOf(
      [tell({ message: "   ", to_user_id: TESS }), tell({ message: " " })],
      nameOf,
      SAM,
    );
    expect(tasks.tell.map((row) => row.index)).toEqual([0, 1]);
    expect(tasks.tasks).toEqual([]);
    expect(tasks.waiting).toEqual({ tell: 0, tasks: 0 });
  });

  it(`lists only the first ${MINUTES_MESSAGES_PER_POST_MAX} sendable tells under To tell; the rest are tasks`, () => {
    const many = Array.from(
      { length: MINUTES_MESSAGES_PER_POST_MAX + 2 },
      (_, n) =>
        item({
          text: `Tell number ${n}`,
          tell: {
            message: `News ${n}`,
            to_user_id: n === 0 ? SAM : TESS,
            to_channel_id: null,
          },
        }),
    );
    // One with nobody picked yet sends nothing, so it uses no place.
    const tasks = minutesDraftTasksOf([tell({}), ...many], nameOf, SAM);
    // The tell to the viewer (index 1) is a task and uses no place either.
    expect(tasks.tell.map((row) => row.index)).toEqual([
      0,
      ...Array.from({ length: MINUTES_MESSAGES_PER_POST_MAX }, (_, n) => n + 2),
    ]);
    expect(tasks.tasks.map((row) => row.index)).toEqual([
      1,
      MINUTES_MESSAGES_PER_POST_MAX + 2,
    ]);
  });

  it("sends it to one member or one conversation, never both", () => {
    const toTess = withTellRecipient(tell({ to_channel_id: CHANNEL }), {
      userId: TESS,
    });
    expect(toTess.tell).toMatchObject({
      to_user_id: TESS,
      to_channel_id: null,
    });
    expect(
      withTellRecipient(toTess, { channelId: CHANNEL }).tell,
    ).toMatchObject({ to_user_id: null, to_channel_id: CHANNEL });
    const plain = item({});
    expect(withTellRecipient(plain, { userId: TESS })).toBe(plain);
  });

  it("rewords the message as typed, cleared too", () => {
    const told = tell({});
    expect(withTellMessage(told, "Retreat is ").tell?.message).toBe(
      "Retreat is ",
    );
    expect(withTellMessage(told, "").tell?.message).toBe("");
  });

  it("makes it a task by clearing the message, so it is a task like any other", () => {
    const task = withoutTell(tell({ to_user_id: TESS }));
    expect(task.tell).toBeNull();
    const tasks = minutesDraftTasksOf([task], nameOf, SAM);
    expect(tasks.tell).toEqual([]);
    expect(tasks.tasks.map((row) => row.title)).toEqual([
      "Tell Tess the retreat moved",
    ]);
  });
});
