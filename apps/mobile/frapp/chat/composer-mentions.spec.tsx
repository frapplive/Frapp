import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  DocumentMentionOption,
  EventMentionOption,
  TaskMentionOption,
} from "@repo/hooks";

const state = vi.hoisted(() => ({
  tasksOn: true,
  eventsOn: false,
  documentsOn: false,
  tasks: [] as TaskMentionOption[],
  events: [] as EventMentionOption[],
  documents: [] as DocumentMentionOption[],
  now: new Date("2026-11-28T12:00:00"),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const { taskMentionFacts } = await vi.importActual<
    typeof import("@repo/hooks/task-mentions")
  >("@repo/hooks/task-mentions");
  const { recordMentionFact } = await vi.importActual<
    typeof import("@repo/hooks/record-mentions")
  >("@repo/hooks/record-mentions");
  return {
    taskMentionFacts,
    recordMentionFact,
    useChapterAccent: () => null,
    useNowDate: () => state.now,
  };
});
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => {
  const { recordMentionSuggestions, taskMentionSuggestions } =
    await vi.importActual<typeof import("@repo/validation")>(
      "@repo/validation",
    );
  return {
    ...(await importOriginal<object>()),
    // The `+` list's reads, which need a query client.
    useRecordMentionsOn: () => ({
      tasks: state.tasksOn,
      events: state.eventsOn,
      documents: state.documentsOn,
      any: state.tasksOn || state.eventsOn || state.documentsOn,
    }),
    useRecordMentionOptions: (query: string | null, now: Date) => ({
      options:
        query === null
          ? []
          : recordMentionSuggestions(
              {
                tasks: state.tasksOn
                  ? taskMentionSuggestions(state.tasks, query)
                  : [],
                events: state.eventsOn ? state.events : [],
                documents: state.documentsOn ? state.documents : [],
              },
              query,
              now,
            ),
      isLoading: false,
    }),
    useRecordMentionLabelFor: () => (target: { id: string }) => target.id,
  };
});
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNowDate: () => state.now,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => () => undefined,
}));

import {
  ASK_COPY,
  COMPOSER_WORDS,
  mentionRoleHint,
  NO_DRAFT_PICKS,
  peopleCountLabel,
  recordMentionToken,
  taskMentionToken,
  type DraftPicks,
} from "@repo/validation";
import {
  Composer,
  type ComposerAsk,
  type ComposerSend,
} from "@/frapp/chat/composer";
import { IntelligenceMark } from "@repo/ui/phone/intelligence-mark";
import { MentionList } from "@/frapp/chat/mention-list";
import { mentionListSaid } from "@repo/hooks/mention-rows";
import type { ComposerMentions } from "@repo/hooks/composer-mentions";
import type { ComposerSendLater } from "@repo/hooks/composer-send-later";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import { SuggestList } from "@repo/ui/phone/suggest-list";
import { Symbol } from "@repo/ui/phone/symbol";
import { FrappUi } from "@/frapp/ui/provider";
import { accent, color } from "@repo/theme/phone";
import { drawnText } from "@/test/screen-text";
import { flatStyle } from "@/test/flat-style";
import { suggestList, suggestRows } from "@/test/suggest-rows";

/**
 * The phone composer's `@` and `+` lists, step 4h of #6851 (#6996), the
 * twin of web's (`apps/web/frapp/chat/mention-list.spec.tsx` and
 * `task-links.spec.tsx`): the same rows in the same order, the same text a
 * pick writes, and the same send. Which rows and the label and token rules
 * are `@repo/validation`'s, specced there; this is the list around them.
 */

const RIDE = "11111111-1111-4111-8111-111111111111";
const RISK = "22222222-2222-4222-8222-222222222222";
const MEETING = "33333333-3333-4333-8333-333333333333";
const POLICY = "44444444-4444-4444-8444-444444444444";

const task = (
  id: string,
  title: string,
  extra: Partial<TaskMentionOption> = {},
): TaskMentionOption => ({
  id,
  title,
  done: false,
  due_date: null,
  due_at: null,
  status: "TODO",
  assignee_id: null,
  assignee_name: null,
  ...extra,
});

/** A role's saved id, which a pick carries (#7614). */
const CABINET = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";

const MENTIONS: ComposerMentions = {
  members: [
    { user_id: "u1", display_name: "Cole Hartman", avatar_url: null },
    { user_id: "u2", display_name: "Ben Castillo", avatar_url: null },
    { user_id: "u3", display_name: "Maya Kim", avatar_url: null },
  ],
  roles: [
    {
      role_id: CABINET,
      name: "Cabinet",
      mentionable: true,
      member_count: 6,
      color: "#8FA8FF",
    },
    { role_id: "r3", name: "Alumni", mentionable: false, member_count: 40 },
    // The whole channel says who it reaches, never a count.
    { role_id: "r4", name: "everyone", mentionable: true, member_count: 26 },
  ],
  spacedNames: ["Cole Hartman", "Ben Castillo", "Maya Kim"],
  titleOf: (id) => (id === "u1" ? "Recruitment Chair" : null),
  avatarFor: () => null,
  avatarTintFor: () => ({ fill: "#333", text: "#eee" }),
};

/**
 * Where the channel keeps the draft (`useChatChannel().draft` and
 * `draftPicks`, #6844): it outlives a composer, as the stored draft
 * outlives the screen.
 */
let kept: { draft: string; picks: DraftPicks };

function Harness({
  onSend,
  ask = null,
  sendLater = null,
}: {
  onSend: (send: ComposerSend) => void;
  ask?: ComposerAsk | null;
  sendLater?: ComposerSendLater | null;
}) {
  const [draft, setDraft] = useState(kept.draft);
  const [picks, setPicks] = useState(kept.picks);
  return (
    <FrappUi>
      <Composer
        placeholder="Message # general"
        draft={draft}
        onDraft={(body) => {
          kept.draft = body;
          setDraft(body);
          if (!body) {
            kept.picks = NO_DRAFT_PICKS;
            setPicks(NO_DRAFT_PICKS);
          }
        }}
        onSend={(send) => {
          onSend(send);
          // The channel empties the draft and its picks once queued.
          kept = { draft: "", picks: NO_DRAFT_PICKS };
          setDraft("");
          setPicks(NO_DRAFT_PICKS);
        }}
        canSend
        error={null}
        mentions={mentions}
        ask={ask}
        draftPicks={picks}
        onDraftPicksChange={(change) => {
          kept.picks = change(kept.picks);
          setPicks(kept.picks);
        }}
        sendLater={sendLater}
      />
    </FrappUi>
  );
}

let tree: ReactTestRenderer | undefined;
const onSend = vi.fn();
/** The roster and roles the list reads; a test may swap them. */
let mentions: ComposerMentions = MENTIONS;

beforeEach(() => {
  mentions = MENTIONS;
  kept = { draft: "", picks: NO_DRAFT_PICKS };
  onSend.mockReset();
  state.tasksOn = true;
  state.eventsOn = false;
  state.documentsOn = false;
  state.now = new Date("2026-11-28T12:00:00");
  state.events = [
    {
      id: MEETING,
      name: "Risk committee meeting",
      start_time: "2026-12-01T19:00:00",
    },
  ];
  state.documents = [
    { id: POLICY, title: "Risk management policy", created_at: null },
  ];
  state.tasks = [
    task(RIDE, "Ride list for formal", { assignee_name: "Cole Hartman" }),
    task(RISK, "Risk policy sign-off", { done: true }),
  ];
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const draw = async (ask: ComposerAsk | null = null) => {
  await act(async () => {
    tree = create(<Harness onSend={onSend} ask={ask} />);
  });
};
const field = () =>
  tree!.root.find((node) => (node.type as unknown) === "TextInput");
/**
 * The field's words: its `value`, or its runs while a picked `@` is drawn
 * in them as a chip.
 */
const words = () =>
  (field().props.value as string | undefined) ?? drawnText(field());
/** The `@`s the field draws as chips, and the colour each is drawn in. */
const chips = () =>
  tree!.root
    .findAll(
      (node) =>
        node.props.testID === "composer-chip" &&
        (node.type as unknown) === "Text",
    )
    .map((node) => ({
      words: drawnText(node),
      color: (
        flatStyle(node.props.style) as {
          color?: string;
        }
      ).color,
    }));
const focus = async () => act(async () => field().props.onFocus());
const blur = async () => act(async () => field().props.onBlur());
/** Typing: the keyboard writes the words, the caret at their end. */
const type = async (words: string) => {
  await act(async () => {
    field().props.onChangeText(words);
    field().props.onSelectionChange({
      nativeEvent: { selection: { start: words.length, end: words.length } },
    });
  });
};
const list = () => suggestList(tree!.root);
const rows = () => suggestRows(tree!.root);
const options = () => rows().map((row) => drawnText(row));
const pickRow = async (index: number) =>
  act(async () => rows()[index]!.props.onPress());
const send = async () => {
  const button = tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === COMPOSER_WORDS.send,
  );
  await act(async () => button.props.onPress());
};

describe("the phone composer's @ list (R6Composer)", () => {
  it("lists people first with their titles, then the roles that can be pinged with how many each reaches", async () => {
    await draw();
    await focus();
    await type("@");
    expect(list()!.props.accessibilityLabel).toBe(COMPOSER_WORDS.mentionList);
    expect(options()).toEqual([
      "CHCole HartmanRecruitment Chair",
      "BCBen Castillo",
      "MKMaya Kim",
      `Cabinet${peopleCountLabel(6)}`,
    ]);
    // A line between the people and the roles, and nowhere else.
    const lines = list()!.findAll(
      (node) =>
        node.props.testID === "menu-row.line" && typeof node.type === "string",
    );
    expect(lines).toHaveLength(1);
    // A role the member may not ping is never offered.
    expect(options().some((row) => row.includes("Alumni"))).toBe(false);
  });

  it("says who @everyone reaches rather than counting it", async () => {
    await draw();
    await focus();
    await type("@ev");
    expect(options()).toEqual([`everyone${mentionRoleHint("everyone")}`]);
  });

  it("draws a typed @ that was never picked, or a pick cut short, as words", async () => {
    await draw();
    await focus();
    await type("@Ben Castillo");
    expect(chips()).toEqual([]);
    expect(field().props.value).toBe("@Ben Castillo");
    await type("ride with @be");
    await pickRow(0);
    expect(chips()).toHaveLength(1);
    await type("ride with @Ben Castil");
    expect(chips()).toEqual([]);
    expect(field().props.value).toBe("ride with @Ben Castil");
  });

  it("stands the list over the words, inside the bar so it scrolls on Android", async () => {
    await draw();
    await focus();
    await type("ride with @be");
    const over = tree!.root.findAll(
      (node) => node.props.testID === "composer-list-over",
    )[0]!;
    // In flow, not drawn outside the foot's bounds, where Android's own
    // touch handling never reaches a scroll view.
    expect(flatStyle(over.props.style)).not.toHaveProperty("position");
    expect(
      over.findAll((node) => node.props.testID === "suggest-list.list"),
    ).not.toHaveLength(0);
    const inside = (id: string) =>
      tree!.root
        .findAll((node) => node.props.testID === id)[0]!
        .findAll((node) => node.props.testID === "suggest-list.list");
    expect(inside("drop")).not.toHaveLength(0);
    expect(inside("drop-well")).toHaveLength(0);
  });

  it("narrows as the name is typed, and isn't drawn when nothing matches", async () => {
    await draw();
    await focus();
    await type("ride with @be");
    expect(options()).toEqual(["BCBen Castillo"]);
    await type("ride with @zz");
    expect(list()).toBeNull();
  });

  it("writes the name picked and sends the person beside the words", async () => {
    await draw();
    await focus();
    await type("ride with @be");
    await pickRow(0);
    expect(words()).toBe("ride with @Ben Castillo ");
    expect(list()).toBeNull();
    // Drawn in the box as its message will draw it: a chip in the chapter's
    // colour (Paul, 2026-12-19).
    expect(chips()).toEqual([{ words: "@Ben Castillo", color: accent.text }]);
    await type("ride with @Ben Castillo tomorrow");
    await send();
    expect(onSend).toHaveBeenCalledWith({
      body: "ride with @Ben Castillo tomorrow",
      mentionPicks: [{ user_id: "u2", label: "Ben Castillo" }],
      rolePicks: [],
      restoreText: "ride with @Ben Castillo tomorrow",
    });
  });

  it("picks a role, which sends no person, held by its saved id (#7614)", async () => {
    await draw();
    await focus();
    await type("@cab");
    await pickRow(0);
    expect(words()).toBe("@Cabinet ");
    // In the role's own colour, as its chip in the message.
    expect(chips()).toEqual([{ words: "@Cabinet", color: "#8FA8FF" }]);
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        body: "@Cabinet",
        mentionPicks: [],
        rolePicks: [{ kind: "role", id: CABINET, label: "Cabinet" }],
      }),
    );
  });

  it("keeps the list open across a space while the words still spell a role, so the plural can be picked", async () => {
    // A chapter with both "New member" and "New members" (Dec 21 report).
    const NEW_MEMBER = "7a1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e01";
    const NEW_MEMBERS = "7a1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e02";
    mentions = {
      ...MENTIONS,
      roles: [
        ...MENTIONS.roles,
        {
          role_id: NEW_MEMBER,
          name: "New member",
          mentionable: true,
          member_count: 1,
        },
        {
          role_id: NEW_MEMBERS,
          name: "New members",
          mentionable: true,
          member_count: 9,
        },
      ],
      spacedNames: [...MENTIONS.spacedNames, "New members", "New member"],
    };
    await draw();
    await focus();
    await type("Oh and @new");
    expect(options().filter((row) => row.startsWith("New"))).toHaveLength(2);
    // The space no longer closes it: "members" narrows it to the plural.
    await type("Oh and @new members");
    expect(list()).not.toBeNull();
    expect(options()).toHaveLength(1);
    expect(options()[0]).toContain("New members");
    await pickRow(0);
    expect(words()).toBe("Oh and @New members ");
    await type("Oh and @New members clean up");
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        rolePicks: [{ kind: "role", id: NEW_MEMBERS, label: "New members" }],
      }),
    );
  });

  it("picks the top row on return while the list is open, instead of a new line", async () => {
    await draw();
    await focus();
    await type("@cab");
    // Return submits rather than writing a new line while the list is open.
    expect(field().props.submitBehavior).toBe("submit");
    await act(async () => field().props.onSubmitEditing());
    expect(words()).toBe("@Cabinet ");
    expect(list()).toBeNull();
    // With the list shut, return writes a new line again.
    expect(field().props.submitBehavior).toBe("newline");
  });

  it("writes a new line on return after a name already written whole, as the pick would change nothing", async () => {
    await draw();
    await focus();
    await type("@Cabinet hi");
    await act(async () =>
      field().props.onSelectionChange({
        nativeEvent: { selection: { start: 8, end: 8 } },
      }),
    );
    expect(list()).not.toBeNull();
    expect(field().props.submitBehavior).toBe("newline");
  });

  it("writes a new line on return after a bare `@`, where no row is named yet", async () => {
    await draw();
    await focus();
    await type("@");
    expect(list()).not.toBeNull();
    expect(field().props.submitBehavior).toBe("newline");
  });

  it("drops a role pick whose name was taken back out of the words", async () => {
    await draw();
    await focus();
    await type("@cab");
    await pickRow(0);
    await type("never mind");
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: "never mind", rolePicks: [] }),
    );
  });

  it("draws a role's row in the role's own colour", async () => {
    await draw();
    await focus();
    await type("@cab");
    const glyphs = tree!.root
      .findAllByType(Symbol)
      .map((node) => node.props.tint as string | undefined);
    expect(glyphs).toContain("#8FA8FF");
  });

  it("drops a pick whose name was taken back out of the words", async () => {
    await draw();
    await focus();
    await type("@be");
    await pickRow(0);
    await type("never mind");
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: "never mind", mentionPicks: [] }),
    );
  });

  it("doesn't open on a draft that came back, or while the field isn't focused", async () => {
    kept.draft = "ask @be";
    await draw();
    await focus();
    expect(list()).toBeNull();
    await blur();
    await type("ask @ben");
    expect(list()).toBeNull();
  });

  it("sends the person picked in a draft that came back (#6844)", async () => {
    await draw();
    await focus();
    await type("@co");
    await pickRow(0);
    act(() => tree!.unmount());
    expect(kept.picks.people).toEqual([
      { user_id: "u1", label: "Cole Hartman" },
    ]);

    await draw();
    expect(words()).toBe("@Cole Hartman ");
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        mentionPicks: [{ user_id: "u1", label: "Cole Hartman" }],
      }),
    );
  });

  it("reads the query at the caret, not the end of the words", async () => {
    await draw();
    await focus();
    await act(async () => {
      field().props.onChangeText("@Ben hi");
      field().props.onSelectionChange({
        nativeEvent: { selection: { start: 4, end: 4 } },
      });
    });
    expect(options()).toEqual(["BCBen Castillo"]);
    await pickRow(0);
    expect(words()).toBe("@Ben Castillo hi");
  });

  it("isn't offered inside an email address", async () => {
    await draw();
    await focus();
    await type("mail cole@ma");
    expect(list()).toBeNull();
  });
});

describe("the phone composer's + list (R6Composer)", () => {
  it("lists the tasks the member can see, open ones first, each with who has it or Done", async () => {
    await draw();
    await focus();
    await type("+");
    expect(list()!.props.accessibilityLabel).toBe(
      COMPOSER_WORDS.linkList(["task"]),
    );
    expect(options()).toEqual([
      "Ride list for formalCole Hartman",
      "Risk policy sign-offDone",
    ]);
  });

  // Small red words don't read on the bar's glass, so the red is a mark.
  it("marks an overdue task with a red symbol, not red words", async () => {
    const [first] = state.tasks;
    state.tasks = [{ ...first!, due_date: "2020-01-01" }];
    await draw();
    await focus();
    await type("+");
    const red = (type: string) =>
      list()!.findAll(
        (node) =>
          (type === "mark"
            ? node.props.name === "problem"
            : (node.type as unknown) === "Text") &&
          JSON.stringify([
            node.props.tint ?? null,
            node.props.style ?? null,
          ]).includes(color.bad),
      );
    expect(red("mark")).not.toHaveLength(0);
    expect(red("words")).toHaveLength(0);
  });

  it("says who has a task and its day under its name, with the whole row to say it", async () => {
    await draw();
    await focus();
    await type("+");
    const parts = (part: string) =>
      list()!.findAll(({ props }) => props.testID === `menu-row.${part}`);
    expect(parts("detail").length).toBeGreaterThan(0);
    expect(parts("after")).toHaveLength(0);
  });

  it("opens on a + that starts a word only, and never beside an open @ list", async () => {
    await draw();
    await focus();
    await type("2 +1 a+b ");
    expect(list()).toBeNull();
    // An @ list stands alone: the + list never opens beside it.
    await type("@maya");
    expect(list()!.props.accessibilityLabel).toBe(COMPOSER_WORDS.mentionList);
    expect(options()).toEqual(["MKMaya Kim"]);
  });

  it("is never offered while the chapter has every kind off", async () => {
    state.tasksOn = false;
    await draw();
    await focus();
    await type("+");
    expect(list()).toBeNull();
  });

  it("writes + and the title, and sends the task's token in its place", async () => {
    await draw();
    await focus();
    await type("read this before saturday +ri");
    await pickRow(0);
    expect(words()).toBe("read this before saturday +Ride list for formal ");
    expect(list()).toBeNull();
    // Typing on after a pick never reopens the list on the pick's `+`.
    await type("read this before saturday +Ride list for formal list");
    expect(list()).toBeNull();
    await send();
    expect(onSend).toHaveBeenCalledWith({
      body: `read this before saturday ${taskMentionToken(RIDE)} list`,
      mentionPicks: [],
      rolePicks: [],
      restoreText: "read this before saturday +Ride list for formal list",
    });
  });

  it("leaves a label the member changed as their words, which link nothing", async () => {
    await draw();
    await focus();
    await type("+ri");
    await pickRow(0);
    await type("+Ride list for formals");
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: "+Ride list for formals" }),
    );
  });

  it("sends the task's token for a draft that came back (#6844)", async () => {
    await draw();
    await focus();
    await type("+rid");
    await pickRow(0);
    act(() => tree!.unmount());
    expect(kept.picks.links).toEqual([
      { kind: "task", id: RIDE, label: "+Ride list for formal" },
    ]);

    await draw();
    expect(words()).toBe("+Ride list for formal ");
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: taskMentionToken(RIDE) }),
    );
    // Sent: the words and the picks are both spent.
    expect(kept).toEqual({ draft: "", picks: NO_DRAFT_PICKS });
  });

  it("spends the picks with the send: the same words typed again link nothing", async () => {
    await draw();
    await focus();
    await type("+ri");
    await pickRow(0);
    await send();
    // From its first letter: the same words whole, this soon, would be the
    // box handing back what was sent (`useClearedOnSend`).
    await type("+");
    await type("+Ride list for formal");
    await send();
    expect(onSend).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: "+Ride list for formal" }),
    );
  });
});

describe("a label erased and picked again", () => {
  it("links the copy picked last", async () => {
    const OTHER = "55555555-5555-4555-8555-555555555555";
    state.tasks = [
      task(RIDE, "Clean kitchen", { assignee_name: "Cole Hartman" }),
      task(OTHER, "Clean kitchen", { assignee_name: "Maya Kim" }),
    ];
    await draw();
    await focus();
    await type("x +clean");
    await pickRow(0);
    await type("x ");
    await type("x +clean");
    const other = options().findIndex((row) => row.includes("Maya Kim"));
    expect(other).toBe(1);
    await pickRow(other);
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: `x ${taskMentionToken(OTHER)}` }),
    );
  });
});

describe("events and documents in the phone's + list (#6843)", () => {
  // (The beforeEach below turns Events and Chapter Files on.)

  beforeEach(() => {
    state.eventsOn = true;
    state.documentsOn = true;
  });

  it("lists an event with its day, then tasks, then a document, as the board does", async () => {
    await draw();
    await focus();
    await type("read this before saturday +ri");
    expect(list()!.props.accessibilityLabel).toBe(
      COMPOSER_WORDS.linkList(["event", "task", "document"]),
    );
    expect(options()).toEqual([
      "Risk committee meetingTuesday, December 1",
      "Ride list for formalCole Hartman",
      "Risk policy sign-offDone",
      "Risk management policyDocument",
    ]);
  });

  it("opens with Tasks off, as long as one kind is on", async () => {
    state.tasksOn = false;
    state.documentsOn = false;
    await draw();
    await focus();
    await type("+");
    expect(list()!.props.accessibilityLabel).toBe(
      COMPOSER_WORDS.linkList(["event"]),
    );
    expect(options()).toEqual(["Risk committee meetingTuesday, December 1"]);
  });

  it("writes + and the name for each pick, and sends each record's own token", async () => {
    await draw();
    await focus();
    await type("+risk c");
    await pickRow(0);
    expect(words()).toBe("+Risk committee meeting ");
    await type("+Risk committee meeting see +risk man");
    await pickRow(0);
    expect(words()).toBe(
      "+Risk committee meeting see +Risk management policy ",
    );
    await send();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        body: `${recordMentionToken("event", MEETING)} see ${recordMentionToken("document", POLICY)}`,
      }),
    );
  });
});

/**
 * Send later clears the box, words and picks, as the request goes; the
 * draft keeper above spends the picks with the words, as
 * `useChatChannel().setDraft` does, so a failed schedule must put them back
 * itself, as today's phone does (#6844).
 */
describe("Send later keeps the @ picks", () => {
  it("puts the people and roles picked back with the words when scheduling fails", async () => {
    const schedule = vi
      .fn<ComposerSendLater["schedule"]>()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(undefined);
    await act(async () => {
      tree = create(
        <Harness onSend={onSend} sendLater={{ offline: false, schedule }} />,
      );
    });
    await focus();
    await type("@ben");
    await pickRow(0);
    await type(`${words()}and @cab`);
    await pickRow(0);
    await type(`${words()}bring chairs`);
    const later = async () => {
      const button = tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "send-button.frame",
      );
      await act(async () => button.props.onLongPress());
      const [row] = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem" &&
          node.props.accessibilityLabel === SCHEDULE_COPY.inAnHour,
      );
      await act(async () => row!.props.onPress());
    };
    await later();
    expect(words()).toBe("@Ben Castillo and @Cabinet bring chairs");
    expect(kept.picks.roles).toHaveLength(1);
    await later();
    expect(schedule).toHaveBeenCalledTimes(2);
    expect(schedule.mock.calls[1]![0]).toEqual(
      expect.objectContaining({
        mentionPicks: [{ user_id: "u2", label: "Ben Castillo" }],
        rolePicks: [{ kind: "role", id: CABINET, label: "Cabinet" }],
      }),
    );
  });
});

/** Frapp's own row, first, where Send would ask it (#7370). */
describe("Frapp in the phone's @ list", () => {
  it("is the first row for a member with Ask, and missing without", async () => {
    await draw({ access: "yes", busy: false, send: vi.fn() });
    await focus();
    await type("@");
    expect(options()[0]).toContain("Frapp");
    // Its mark is two words of its own; the row is heard by what it types.
    expect(rows()[0]!.props.accessibilityLabel).toBe(
      `Frapp, ${ASK_COPY.mention_hint}`,
    );
    expect(options()[0]).toContain(ASK_COPY.mention_hint);
    act(() => tree?.unmount());

    await draw({ access: "no", busy: false });
    await focus();
    await type("@");
    expect(options().some((row) => row.includes(ASK_COPY.mention_hint))).toBe(
      false,
    );
  });
  it("opens an edit with the people and roles its message reached as chips, and keeps them on save (#8371)", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    await act(async () => {
      tree = create(
        <FrappUi>
          <Composer
            placeholder="Message # general"
            draft=""
            onDraft={vi.fn()}
            onSend={vi.fn()}
            canSend
            error={null}
            mentions={MENTIONS}
            target={{
              kind: "edit",
              messageId: "m3",
              text: "@Maya Kim and @Cabinet at 7",
              mentioned: ["u3"],
              rolePicks: [{ kind: "role", id: CABINET, label: "Cabinet" }],
            }}
            onCancelTarget={vi.fn()}
            onSaveEdit={onSaveEdit}
          />
        </FrappUi>,
      );
    });
    expect(chips()).toEqual([
      { words: "@Maya Kim", color: accent.text },
      { words: "@Cabinet", color: "#8FA8FF" },
    ]);
    await focus();
    await type("@Maya Kim and @Cabinet at 7!");
    const save = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === COMPOSER_WORDS.saveEdit,
    );
    await act(async () => save.props.onPress());
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m3",
      "@Maya Kim and @Cabinet at 7!",
      [{ user_id: "u3", label: "Maya Kim" }],
      [{ kind: "role", id: CABINET, label: "Cabinet" }],
    );
  });

  it("keeps a link picked in an edit before the chapter's names come in (#8791)", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const editing = (names: ComposerMentions) => (
      <FrappUi>
        <Composer
          placeholder="Message # general"
          draft=""
          onDraft={vi.fn()}
          onSend={vi.fn()}
          canSend
          error={null}
          mentions={names}
          target={{
            kind: "edit",
            messageId: "m3",
            text: "@Maya Kim see",
            mentioned: ["u3"],
          }}
          onCancelTarget={vi.fn()}
          onSaveEdit={onSaveEdit}
        />
      </FrappUi>
    );
    await act(async () => {
      tree = create(editing({ ...MENTIONS, members: [], roles: [] }));
    });
    await focus();
    await type("@Maya Kim see +ri");
    await pickRow(0);
    await act(async () => tree!.update(editing(MENTIONS)));
    const save = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === COMPOSER_WORDS.saveEdit,
    );
    await act(async () => save.props.onPress());
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m3",
      `@Maya Kim see ${taskMentionToken(RIDE)}`,
      [{ user_id: "u3", label: "Maya Kim" }],
      [],
    );
  });
});

it("names Frapp's own row with its mark, and picks it", async () => {
  const ask = { kind: "ask", label: "Frapp Intelligence" } as const;
  const pick = vi.fn();
  const kinds = { tasks: false, events: false, documents: false };
  let list: ReactTestRenderer;
  await act(async () => {
    list = create(
      <MentionList
        list={{
          ...({} as Parameters<typeof MentionList>[0]["list"]),
          open: true,
          rows: [ask],
          said: mentionListSaid([ask], null, kinds, new Date(2026, 11, 28)),
          pick,
        }}
      />,
    );
  });
  const drawn = list!.root.findByType(SuggestList).props;
  expect(drawn.rows[0].wordmark.type).toBe(IntelligenceMark);
  drawn.onPick(0);
  expect(pick).toHaveBeenCalledWith(ask);
});
