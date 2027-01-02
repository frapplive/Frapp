import { useState, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActResponse,
  AiSuggestion,
  AskCardEnd,
  AskProposalResolution,
} from "@repo/hooks";
import { ACT_COPY, ASK_CARDS_COPY } from "@repo/validation";

/**
 * What Frapp Intelligence offers to make, on the phone: web's
 * `ask-card.spec.tsx` for the same states, and where Edit goes here: New
 * event's and New task's own screens, over the conversation.
 */

const { ME, JORDAN, SAM } = vi.hoisted(() => ({
  ME: "u-me",
  JORDAN: "u-jordan",
  SAM: "u-sam",
}));

const state = vi.hoisted(() => ({
  accept: vi.fn(),
  dismiss: vi.fn(),
  audience: vi.fn(),
  navigate: vi.fn(),
  permissions: ["ai:use", "ai:act"] as string[],
  retry: vi.fn(),
  cards: {
    byId: new Map<string, unknown>(),
    settled: true,
    failed: false,
  } as {
    byId: Map<string, unknown>;
    settled: boolean;
    failed: boolean;
    ends?: Map<string, string>;
  },
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/hooks/use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ai-suggestions")>()),
  useAcceptAiSuggestion: () => ({
    mutateAsync: state.accept,
    isPending: false,
  }),
  useDismissAiSuggestion: () => ({
    mutateAsync: state.dismiss,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-act", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-act")>()),
  useActEventAudience: () => ({
    mutateAsync: state.audience,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-who-directory", async () => {
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    members: [
      { user_id: ME, display_name: "Elias Brandt", role_ids: ["cab"] },
      { user_id: JORDAN, display_name: "Jordan Ellis", role_ids: ["cab"] },
      { user_id: SAM, display_name: "Sam Lee", role_ids: [] },
    ],
    roles: [{ id: "cab", name: "Cabinet", tier_id: null, display_order: 0 }],
    tiers: [],
    groups: [],
    viewerUserId: ME,
  });
  return {
    useWhoDirectory: () => ({
      directory,
      people: "ready",
      sets: "ready",
      followers: [],
      retry: () => undefined,
    }),
  };
});
// An event its form made is read back from the calendar.
vi.mock("@repo/hooks/shared-event", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/shared-event")>()),
  useEventAsPosted: () => ({ event: null, gone: false }),
}));
vi.mock("@repo/hooks/use-ask-cards", () => ({
  useAskCards: () => ({
    ends: new Map(),
    retry: state.retry,
    ...state.cards,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useViewerUserId: () => ME,
}));
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-types")>()),
  useEventTypes: () => ({
    data: [{ id: "type-cab", name: "Cabinet meeting", color_key: "blue" }],
  }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: [{ id: "cab", name: "Cabinet" }] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => {
  const names: Record<string, string> = {
    [ME]: "Elias Brandt",
    [JORDAN]: "Jordan Ellis",
    [SAM]: "Sam Lee",
  };
  return {
    ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
    useChapterRoster: () => ({
      data: Object.keys(names).map((user_id) => ({
        user_id,
        display_name: names[user_id],
      })),
    }),
    useMembers: () => ({
      data: [
        { user_id: ME, role_ids: ["cab"] },
        { user_id: JORDAN, role_ids: ["cab"] },
        { user_id: SAM, role_ids: [] },
      ],
    }),
    useMemberDisplayNames: () => ({
      nameFor: (id: string) => names[id] ?? null,
      typistLabelFor: () => null,
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
  };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));
vi.mock("../shell/use-shell-nav", () => ({
  useShellNav: () => state.navigate,
}));
vi.mock("./report-answer-sheet", () => ({
  ReportAnswerSheet: () => null,
}));
// The forms are New event's and New task's own (their specs); here, only
// what the card seeds them with and what their Create and Cancel come to.
vi.mock("../events/event-form-screen", async () => {
  const { Text } = await import("react-native");
  return {
    NewEventScreen: ({
      seed,
      onClose,
      settle,
    }: {
      seed: { draft: { name: string }; key: string };
      onClose: () => void;
      settle: (id: string | null) => void;
    }) => (
      <>
        <Text>{`Event form: ${seed.draft.name}, ${seed.key}`}</Text>
        <Text
          accessibilityLabel="Form create"
          onPress={() => {
            onClose();
            settle("e-made");
          }}
        >
          Create
        </Text>
        <Text accessibilityLabel="Form cancel" onPress={onClose}>
          Cancel
        </Text>
      </>
    ),
  };
});
vi.mock("../tasks/task-form-screen", async () => {
  const { Text } = await import("react-native");
  return {
    SuggestionTaskScreen: ({
      openWho,
      seed,
      onClose,
      onCreate,
    }: {
      seed: {
        title: string;
        assigneeIds: string[];
        recurrenceRule?: string;
        pointReward?: number | null;
        proofKind?: string | null;
      };
      openWho?: boolean;
      onClose: () => void;
      onCreate: (edits: object) => Promise<void>;
    }) => (
      <>
        {openWho ? <Text>Who is open</Text> : null}
        <Text>{`Task form: ${seed.title}, ${seed.assigneeIds.join(" ")}, ${seed.recurrenceRule ?? "once"}, ${seed.pointReward ?? 0} points, proof ${seed.proofKind ?? "none"}`}</Text>
        <Text
          accessibilityLabel="Form create"
          onPress={() => void onCreate({ title: seed.title }).then(onClose)}
        >
          Create
        </Text>
      </>
    ),
  };
});

import { forgetAskCard } from "@repo/hooks";
import { TaskCard } from "@repo/ui/phone/task-card";
import { Ticket } from "@repo/ui/phone/ticket";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { AskAnswerCards, AskProposalCard } from "./ask-card";
import { AskCardForms } from "./ask-card-forms";

type Event = NonNullable<AiSuggestion["new_event"]>;
type Task = NonNullable<AiSuggestion["task"]>;
type Points = NonNullable<AiSuggestion["points"]>;

const EVENT = {
  name: "Cabinet Meeting",
  description: null,
  location: "Chapter room",
  start_time: "2099-12-07T01:00:00.000Z",
  end_time: "2099-12-07T02:00:00.000Z",
  point_value: 5,
  points_from: null,
  event_type_id: "type-cab",
  is_mandatory: false,
  attendance: { everyone: "not_invited", roles: { cab: "required" } },
  attendance_line: "Cabinet required",
  invitees_line: null,
  attendance_from: null,
  recurrence_rule: null,
  timing: "timed",
} as unknown as Event;

const TASK = {
  title: "Book the formal bus",
  description: null,
  assignee_id: JORDAN,
  due_date: "2099-12-04",
  due_at: null,
  subtasks: [],
} as unknown as Task;

const POINTS = {
  amount: 5,
  reason: "Philanthropy",
  target_user_ids: [JORDAN, SAM],
} as unknown as Points;

function proposed(over: Partial<AiSuggestion>): ActResponse {
  return {
    status: "proposed",
    suggestion: {
      id: "s-1",
      kind: "act",
      status: "pending",
      task: null,
      points: null,
      new_event: null,
      event: null,
      ...over,
    },
    notes: [],
    available_actions: [],
  } as unknown as ActResponse;
}

/** The Ask screen's part: a turn's card, and the place its forms open. */
function Turn({ proposal }: { proposal: ActResponse }) {
  const [resolution, setResolution] = useState<AskProposalResolution | null>(
    null,
  );
  return (
    <AskProposalCard
      proposal={proposal}
      resolution={resolution}
      onProposal={() => undefined}
      onResolved={setResolution}
    />
  );
}

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  // What a card keeps lives past it, by its id; each test starts afresh.
  forgetAskCard("s-1");
});

function draw(node: ReactNode) {
  act(() => {
    tree = create(
      <FrappUi>
        <AskCardForms>{node}</AskCardForms>
      </FrappUi>,
    );
  });
}

const words = () => screenText(tree!);
const labelled = (label: string) =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" && node.props.accessibilityLabel === label,
  );
async function press(label: string) {
  const [target] = labelled(label);
  if (!target) throw new Error(`Nothing labelled "${label}"`);
  await act(async () => {
    target.props.onPress?.({ nativeEvent: { pageX: 0, pageY: 0 } });
  });
}
const ended = () => tree!.root.findAllByProps({ testID: "ask-card-ended" });

beforeEach(() => {
  pointWords.current = { point: "point", points: "points" };
  state.accept.mockReset().mockResolvedValue({ result: null });
  state.dismiss.mockReset().mockResolvedValue({});
  state.navigate.mockReset();
  state.permissions = ["ai:use", "ai:act"];
  state.cards = { byId: new Map(), settled: true, failed: false };
});

describe("Ask's edits to an event on the phone (#7997)", () => {
  const dayOne = {
    id: "e-day-1",
    name: "Work Week Day 1",
    start_time: "2099-01-09T14:00:00.000Z",
    end_time: "2099-01-09T22:00:00.000Z",
    start_date: null,
    end_date: null,
  };

  it("adds the item to the one event it fits, and stays, saying so", async () => {
    draw(
      <Turn
        proposal={proposed({
          agenda_items: {
            items: ["Third floor bathroom fan"],
            events: [dayOne],
            event_id: dayOne.id,
          },
        })}
      />,
    );
    expect(words()).toContain("Third floor bathroom fan");
    expect(words()).toContain("Work Week Day 1");
    await press(ACT_COPY.add_to_agenda);
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    expect(ended()).toHaveLength(1);
    expect(words()).toContain(ACT_COPY.done_agenda);
  });

  it("changes every meeting of a series only when All events is held", async () => {
    draw(
      <Turn
        proposal={proposed({
          event_change: {
            event: dayOne,
            repeats: true,
            scope: "instance",
            changes: [
              {
                field: "location",
                before: "House",
                after: "Library",
                added: null,
              },
            ],
          },
        })}
      />,
    );
    expect(words()).toContain("House");
    expect(words()).toContain("Library");
    await press(ACT_COPY.scope_all);
    await press(ACT_COPY.save_change);
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      eventChangeScope: "series",
    });
  });
});

describe("an event card on the phone", () => {
  it("is the event's ticket, with its type and who the role brings in", () => {
    draw(<Turn proposal={proposed({ new_event: EVENT })} />);
    expect(tree!.root.findAllByType(Ticket)).toHaveLength(1);
    expect(words()).toContain("Cabinet meeting");
    expect(words()).toContain("Chapter room");
    expect(words()).toContain("Cabinet");
    expect(words()).toContain("Cabinet required · 2 people");
  });

  it("keeps its ticket once created, says who heard, and opens the event", async () => {
    state.accept.mockResolvedValue({ result: { id: "e-1" } });
    draw(<Turn proposal={proposed({ new_event: EVENT })} />);
    await press(ACT_COPY.create_event);
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    expect(ended()).not.toHaveLength(0);
    expect(words()).toContain(ACT_COPY.created);
    const link = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "link",
    )[0]!;
    act(() => link.props.onPress());
    expect(state.navigate).toHaveBeenCalledWith(expect.stringContaining("e-1"));
  });

  it("with no time, asks for one and holds Create event", async () => {
    draw(
      <Turn
        proposal={proposed({
          new_event: { ...EVENT, timing: "time_tbd" } as Event,
        })}
      />,
    );
    expect(words()).toContain(ACT_COPY.ask_time);
    await press(ACT_COPY.create_event);
    expect(state.accept).not.toHaveBeenCalled();
    await press(ACT_COPY.add_time);
    expect(words()).toContain("Event form: Cabinet Meeting, ask:s-1");
  });

  it("asks how many points where nobody said, and sends the pick", async () => {
    draw(
      <Turn
        proposal={proposed({
          new_event: { ...EVENT, point_value: null } as Event,
        })}
      />,
    );
    expect(words()).toContain(ACT_COPY.ask_points);
    await press(ACT_COPY.create_event);
    expect(state.accept).not.toHaveBeenCalled();
    await press("10");
    expect(words()).toContain("10 points");
    await press(ACT_COPY.create_event);
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      newEventPoints: 10,
    });
  });

  it("opens New event over the conversation on Edit, seeded from the card, and its Create is the confirm", async () => {
    draw(<Turn proposal={proposed({ new_event: EVENT })} />);
    await press(ACT_COPY.edit);
    expect(words()).toContain("Event form: Cabinet Meeting, ask:s-1");
    await press("Form create");
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      newEventId: "e-made",
    });
    expect(words()).toContain(ACT_COPY.created);
  });
});

describe("a task card on the phone", () => {
  it("says who and when, and creates it as it stands", async () => {
    draw(<Turn proposal={proposed({ task: TASK })} />);
    expect(words()).toContain("Jordan Ellis");
    await press(ACT_COPY.create_task);
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    expect(words()).toContain("Created. Jordan has been notified.");
  });

  it("opens New task on the card on Edit, its repeat set (#6692), and its Create is the confirm", async () => {
    draw(
      <Turn
        proposal={proposed({
          task: {
            ...TASK,
            recurrence_rule: "FREQ=WEEKLY;BYDAY=FR",
            point_reward: 10,
            proof_kind: "photo",
          } as Task,
        })}
      />,
    );
    await press(ACT_COPY.edit);
    expect(words()).toContain(
      `Task form: Book the formal bus, ${JORDAN}, FREQ=WEEKLY;BYDAY=FR, 10 points, proof photo`,
    );
    await press("Form create");
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      task: { title: "Book the formal bus" },
    });
  });

  it("asks who it is for when nobody is named, rather than creating", async () => {
    draw(
      <Turn proposal={proposed({ task: { ...TASK, assignee_id: null } })} />,
    );
    await press(ACT_COPY.create_task);
    expect(state.accept).not.toHaveBeenCalled();
    expect(words()).toContain(ACT_COPY.ask_who);
    await press(ACT_COPY.pick_someone);
    expect(words()).toContain("Who is open");
    expect(words()).toContain("Task form: Book the formal bus");
  });
});

describe("a points card on the phone", () => {
  it("names the change and its action in the chapter's word (#7551)", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    draw(<Turn proposal={proposed({ points: { ...POINTS, amount: 1 } })} />);
    expect(words()).toContain("Give 1 merit to 2 members");
    expect(words()).toContain("2 merits in all, in 2 separate changes.");
    expect(words()).not.toContain("points");
    await press("Give 1 merit");
    expect(state.accept).toHaveBeenCalled();
  });

  it("names the change, and sends the member taken off", async () => {
    draw(<Turn proposal={proposed({ points: POINTS })} />);
    expect(words()).toContain("Give 5 points to 2 members");
    await press(`${ACT_COPY.remove_member} Sam Lee`);
    expect(words()).toContain("Give 5 points to 1 member");
    await press("Give 5 points");
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      points: { target_user_ids: [JORDAN] },
    });
  });
});

describe("how a card ends on the phone", () => {
  it("folds a dismissed card to one line, from the ⋯", async () => {
    draw(<Turn proposal={proposed({ task: TASK })} />);
    await press("More for Book the formal bus");
    const dismiss = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === ACT_COPY.dismiss,
    )[0];
    expect(dismiss).toBeDefined();
    await act(async () => dismiss!.props.onPress?.());
    expect(state.dismiss).toHaveBeenCalledWith("s-1");
    expect(words()).toContain(ACT_COPY.cancelled);
    expect(words()).toContain("Book the formal bus");
    expect(tree!.root.findAllByType(TaskCard)).toHaveLength(0);
  });

  it("brings the card back when the opened form is cancelled", async () => {
    draw(<Turn proposal={proposed({ new_event: EVENT })} />);
    await press(ACT_COPY.edit);
    await press("Form cancel");
    expect(labelled(ACT_COPY.create_event)).not.toHaveLength(0);
    expect(words()).not.toContain("Event form:");
  });

  it("asks which event, and says what it can do instead", async () => {
    draw(
      <Turn
        proposal={
          {
            status: "needs_event",
            notes: [],
            available_actions: [],
            event_choice: {
              amount: 5,
              reason: "Came",
              events: [
                {
                  id: "e-9",
                  name: "Chapter",
                  start_time: "2099-12-01T01:00:00.000Z",
                },
              ],
            },
          } as unknown as ActResponse
        }
      />,
    );
    expect(words()).toContain(ACT_COPY.pick_event);
    act(() => tree!.unmount());
    draw(
      <Turn
        proposal={
          {
            status: "no_action",
            notes: [],
            available_actions: ["create_task"],
          } as unknown as ActResponse
        }
      />,
    );
    expect(words()).toContain(ACT_COPY.no_action);
    expect(words()).toContain(ACT_COPY.action_labels.create_task);
  });

  it("shows the notes beside a card (#6702)", () => {
    draw(
      <Turn
        proposal={
          {
            ...proposed({ points: POINTS }),
            notes: [{ type: "self_left_out" }],
          } as unknown as ActResponse
        }
      />,
    );
    expect(words()).toContain(ACT_COPY.self_left_out);
  });

  it("says a card that stopped waiting is gone", async () => {
    state.accept.mockRejectedValue({ code: "ai.suggestion.decided" });
    draw(<Turn proposal={proposed({ task: TASK })} />);
    await press(ACT_COPY.create_task);
    expect(words()).toContain(ACT_COPY.gone);
  });

  it("keeps the card with the refusal in its words", async () => {
    state.accept.mockRejectedValue({ code: "ai.suggestion.incomplete" });
    draw(<Turn proposal={proposed({ task: TASK })} />);
    await press(ACT_COPY.create_task);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: ACT_COPY.refused_confirm["ai.suggestion.incomplete"],
      }),
    );
    expect(ended()).toHaveLength(0);
  });

  it("says what was left unsaid", () => {
    draw(
      <Turn
        proposal={
          {
            status: "unclear",
            missing: "title",
            notes: [],
            available_actions: [],
          } as unknown as ActResponse
        }
      />,
    );
    expect(words()).toContain(ACT_COPY.missing.title);
  });
});

describe("AskAnswerCards on the phone", () => {
  it("holds a place while read, then draws the card, and one no longer held is gone", async () => {
    state.cards = { byId: new Map(), settled: false, failed: false };
    const ended: Record<string, AskCardEnd> = {};
    draw(<AskAnswerCards ids={["s-1"]} ended={ended} onEnded={vi.fn()} />);
    expect(
      tree!.root.findAllByProps({ testID: "ask-card-waiting" }),
    ).not.toHaveLength(0);
    act(() => tree!.unmount());
    state.cards = {
      byId: new Map([["s-1", proposed({ task: TASK }).suggestion]]),
      settled: true,
      failed: false,
    };
    const onEnded = vi.fn();
    draw(
      <AskAnswerCards ids={["s-1", "s-2"]} ended={ended} onEnded={onEnded} />,
    );
    expect(words()).toContain("Book the formal bus");
    expect(words()).toContain(ACT_COPY.gone);
    await press(ACT_COPY.create_task);
    expect(onEnded).toHaveBeenCalledWith(
      "s-1",
      expect.objectContaining({ headline: "Book the formal bus" }),
    );
  });

  it("says of each of a two-card answer's missing cards what became of it (#7740)", () => {
    state.cards = {
      byId: new Map(),
      settled: true,
      failed: false,
      ends: new Map([
        ["s-1", "dismissed"],
        ["s-2", "unavailable"],
      ]),
    };
    draw(<AskAnswerCards ids={["s-1", "s-2"]} ended={{}} onEnded={vi.fn()} />);
    expect(words()).toContain(ACT_COPY.gone_dismissed);
    expect(words()).toContain(ACT_COPY.gone_unavailable);
    expect(words()).not.toContain(ACT_COPY.gone);
  });

  it("never folds a card that may still wait, and reads it again on Try again", async () => {
    state.cards = { byId: new Map(), settled: false, failed: true };
    state.retry.mockClear();
    draw(<AskAnswerCards ids={["s-1"]} ended={{}} onEnded={vi.fn()} />);
    expect(words()).toContain(ASK_CARDS_COPY.unread);
    expect(words()).not.toContain(ACT_COPY.gone);
    await press(ASK_CARDS_COPY.retry);
    expect(state.retry).toHaveBeenCalledTimes(1);
  });
});
