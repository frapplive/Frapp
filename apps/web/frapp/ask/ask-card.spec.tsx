import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActResponse,
  AiSuggestion,
  AskCardEnd,
  AskProposalResolution,
} from "@repo/hooks";
import {
  ACT_COPY,
  ASK_CARDS_COPY,
  REPEAT_PRESET_LABELS,
} from "@repo/validation";

/**
 * Ask's cards in the new app (cutover 3E6, #7367; R11Card, R15Ask): each
 * card state, the fold, and Edit growing the card in place. What Confirm
 * sends is `use-ask-proposal-card`'s own spec; here it is the card that
 * reads and the presses that reach it.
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
vi.mock("../ui/toast", async (importOriginal) => ({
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
// The form is New event's own (`event-form.spec.tsx`); here, only what the
// card seeds it with and what its Create and Cancel come to.
vi.mock("../events/event-form", () => ({
  NewEventPane: ({
    seed,
    onClose,
    onCreated,
  }: {
    seed: { draft: { name: string; pointsInput: string }; key: string };
    onClose: () => void;
    onCreated: (id: string | null) => void;
  }) => (
    <section aria-label="Editing">
      <p>{`Form: ${seed.draft.name}, ${seed.draft.pointsInput} points, ${seed.key}`}</p>
      <button type="button" onClick={() => onCreated("e-made")}>
        Create event
      </button>
      <button type="button" onClick={onClose}>
        Cancel
      </button>
    </section>
  ),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./report-answer-dialog", () => ({
  ReportAnswerDialog: ({ askId }: { askId: string }) => (
    <div role="dialog">{`Report ${askId}`}</div>
  ),
}));

import { forgetAskCard } from "@repo/hooks";
import { AskAnswerCards, AskProposalCard } from "./ask-card";

// What a card keeps lives past it, by its id; each test starts afresh.
afterEach(() => forgetAskCard("s-1"));

type Event = NonNullable<AiSuggestion["new_event"]>;
type Task = NonNullable<AiSuggestion["task"]>;
type Points = NonNullable<AiSuggestion["points"]>;

const EVENT: Event = {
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
  attendance_line: "Cabinet required, nobody else invited",
  invitees_line: null,
  attendance_from: null,
  recurrence_rule: null,
  timing: "timed",
} as unknown as Event;

const TASK: Task = {
  title: "Book the formal bus",
  description: null,
  assignee_id: JORDAN,
  due_date: "2099-12-04",
  due_at: null,
  subtasks: [],
} as unknown as Task;

const POINTS: Points = {
  amount: 5,
  reason: "Philanthropy",
  target_user_ids: [JORDAN, SAM],
} as unknown as Points;

function suggestion(over: Partial<AiSuggestion>): AiSuggestion {
  return {
    id: "s-1",
    kind: "act",
    status: "pending",
    task: null,
    points: null,
    new_event: null,
    event: null,
    ...over,
  } as AiSuggestion;
}

function proposed(over: Partial<AiSuggestion>): ActResponse {
  return {
    status: "proposed",
    suggestion: suggestion(over),
    notes: [],
    available_actions: [],
  } as unknown as ActResponse;
}

/** One turn's card, holding its own resolution the way `useAsk` does. */
function Turn({
  proposal,
  onResolved,
  onProposal = () => undefined,
}: {
  proposal: ActResponse;
  onResolved?: (resolution: AskProposalResolution) => void;
  onProposal?: (proposal: ActResponse) => void;
}) {
  const [resolution, setResolution] = useState<AskProposalResolution | null>(
    null,
  );
  return (
    <AskProposalCard
      proposal={proposal}
      resolution={resolution}
      onProposal={onProposal}
      onResolved={(next) => {
        onResolved?.(next);
        setResolution(next);
      }}
    />
  );
}

const named = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  pointWords.current = { point: "point", points: "points" };
  state.accept.mockReset().mockResolvedValue({ result: null });
  state.dismiss.mockReset().mockResolvedValue({});
  state.audience.mockReset();
  state.permissions = ["ai:use", "ai:act"];
  state.cards = { byId: new Map(), settled: true, failed: false };
});

describe("Ask's edits to an event on the calendar (#7997)", () => {
  const dayOne = {
    id: "e-day-1",
    name: "Work Week Day 1",
    start_time: "2099-01-09T14:00:00.000Z",
    end_time: "2099-01-09T22:00:00.000Z",
    start_date: null,
    end_date: null,
  };
  const dayTwo = {
    ...dayOne,
    id: "e-day-2",
    name: "Work Week Day 2",
    start_time: "2099-01-10T14:00:00.000Z",
    end_time: "2099-01-10T22:00:00.000Z",
  };

  it("adds the item to the event picked, and folds to a line naming it", async () => {
    render(
      <Turn
        proposal={proposed({
          agenda_items: {
            items: ["Third floor bathroom fan"],
            events: [dayOne, dayTwo],
            event_id: dayOne.id,
          },
        })}
      />,
    );
    const card = screen.getByRole("region", {
      name: ACT_COPY.card_agenda_title,
    });
    expect(
      within(card).getByText("Third floor bathroom fan"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(card).getByRole("button", { name: /Work Week Day 1/ }),
    );
    await userEvent.click(
      screen.getByRole("option", { name: /Work Week Day 2/ }),
    );
    await userEvent.click(named(ACT_COPY.add_to_agenda));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      agendaEventId: dayTwo.id,
    });
    const fold = screen.getByTestId("ask-card-fold");
    expect(fold).toHaveTextContent(ACT_COPY.done_agenda);
    expect(
      within(fold).getByRole("link", { name: "Work Week Day 2" }),
    ).toHaveAttribute("href", expect.stringContaining(dayTwo.id));
  });

  it("shows only the changed rows, the notes kept and what is added", async () => {
    render(
      <Turn
        proposal={proposed({
          event_change: {
            event: dayOne,
            // Notes added to stay with this meeting: no choice is offered.
            repeats: false,
            scope: "instance",
            changes: [
              {
                field: "notes",
                before: "Park on the street.",
                after: "Park on the street.\nBring ladders.",
                added: "Bring ladders.",
              },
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
    const card = screen.getByRole("region", {
      name: ACT_COPY.card_event_change_title,
    });
    expect(within(card).getByText("Park on the street.")).toBeInTheDocument();
    expect(within(card).getByText("Bring ladders.")).toBeInTheDocument();
    expect(within(card).getByText("House").tagName).toBe("S");
    expect(within(card).getByText("Library")).toBeInTheDocument();
    expect(
      within(card).queryByRole("radio", { name: ACT_COPY.scope_all }),
    ).toBeNull();
    await userEvent.click(named(ACT_COPY.save_change));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    const fold = screen.getByTestId("ask-card-fold");
    expect(fold).toHaveTextContent(ACT_COPY.done_event_change);
    expect(
      within(fold).getByRole("link", { name: "Work Week Day 1" }),
    ).toBeInTheDocument();
  });

  it("starts a series card where it was prepared and sends the meetings picked", async () => {
    render(
      <Turn
        proposal={proposed({
          event_change: {
            event: dayOne,
            repeats: true,
            scope: "series",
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
    const card = screen.getByRole("region", {
      name: ACT_COPY.card_event_change_title,
    });
    expect(
      within(card).getByRole("radio", { name: ACT_COPY.scope_all }),
    ).toBeChecked();
    await userEvent.click(
      within(card).getByRole("radio", { name: ACT_COPY.scope_this }),
    );
    await userEvent.click(named(ACT_COPY.save_change));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      eventChangeScope: "instance",
    });
  });

  it("opens the event itself from Edit", async () => {
    render(
      <Turn
        proposal={proposed({
          event_change: {
            event: dayOne,
            repeats: false,
            scope: "instance",
            changes: [
              {
                field: "name",
                before: "Work Week Day 1",
                after: "Grad work party",
                added: null,
              },
            ],
          },
        })}
      />,
    );
    await userEvent.click(named(ACT_COPY.edit));
    expect(router.push).toHaveBeenCalledWith(
      expect.stringContaining(dayOne.id),
    );
  });
});

describe("an event card (R11Card)", () => {
  it("reads as its type, its name, when, where and who the role brings in", () => {
    render(<Turn proposal={proposed({ new_event: EVENT })} />);
    const card = screen.getByRole("region", { name: "Cabinet Meeting" });
    expect(within(card).getByText("Cabinet meeting")).toBeInTheDocument();
    expect(within(card).getByText("Chapter room")).toBeInTheDocument();
    expect(within(card).getByText("Cabinet")).toBeInTheDocument();
    expect(
      within(card).getByText("2 people, all required"),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("img", { name: "Jordan Ellis" }),
    ).toBeInTheDocument();
    expect(named(ACT_COPY.create_event)).toBeInTheDocument();
    expect(named(ACT_COPY.edit)).toBeInTheDocument();
  });

  it("folds to one green-check line once created, naming the event as a link to it", async () => {
    state.accept.mockResolvedValue({ result: { id: "e-1" } });
    render(<Turn proposal={proposed({ new_event: EVENT })} />);
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    const fold = screen.getByTestId("ask-card-fold");
    expect(fold).toHaveTextContent(ACT_COPY.done_event);
    expect(
      within(fold).getByRole("link", { name: "Cabinet Meeting" }),
    ).toHaveAttribute("href", expect.stringContaining("e-1"));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("with something missing, says Add in the row and greys Create event until a time is set (R15Ask)", async () => {
    render(
      <Turn
        proposal={proposed({
          new_event: { ...EVENT, timing: "time_tbd", location: null } as Event,
        })}
      />,
    );
    expect(named(ACT_COPY.create_event)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(named(ACT_COPY.add_place)).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).not.toHaveBeenCalled();
    // Add a time opens the card's form.
    await userEvent.click(named(ACT_COPY.add_time));
    expect(screen.getByRole("region", { name: "Editing" })).toBeInTheDocument();
  });

  it("asks for points nobody said, and sends what was typed", async () => {
    render(
      <Turn
        proposal={proposed({ new_event: { ...EVENT, point_value: null } })}
      />,
    );
    expect(screen.getByText(ACT_COPY.points_missing)).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole("textbox", { name: ACT_COPY.points_label }),
      "3",
    );
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1", newEventPoints: 3 });
  });

  it("grows into New event's form in place on Edit, seeded from the card, and Create there is the confirm", async () => {
    render(
      <Turn
        proposal={proposed({ new_event: { ...EVENT, point_value: null } })}
      />,
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: ACT_COPY.points_label }),
      "4",
    );
    await userEvent.click(named(ACT_COPY.edit));
    expect(
      screen.getByText("Form: Cabinet Meeting, 4 points, ask:s-1"),
    ).toBeInTheDocument();
    await userEvent.click(named("Create event"));
    // The form made it; the proposal records it.
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      newEventId: "e-made",
    });
    expect(await screen.findByTestId("ask-card-fold")).toHaveTextContent(
      ACT_COPY.done_event,
    );
  });

  it("puts the card back on the form's Cancel", async () => {
    render(<Turn proposal={proposed({ new_event: EVENT })} />);
    await userEvent.click(named(ACT_COPY.edit));
    await userEvent.click(named("Cancel"));
    expect(
      screen.getByRole("region", { name: "Cabinet Meeting" }),
    ).toBeInTheDocument();
  });
});

describe("a task card", () => {
  it("shows who and when as pickers, and creates it as it stands", async () => {
    render(<Turn proposal={proposed({ task: TASK })} />);
    expect(
      screen.getByRole("button", { name: /For, Jordan Ellis/ }),
    ).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    expect(screen.getByTestId("ask-card-fold")).toHaveTextContent(
      ACT_COPY.done_task,
    );
  });

  it("turns its words into fields on Edit, and sends only what changed", async () => {
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(named(ACT_COPY.edit));
    const name = screen.getByRole("textbox", {
      name: ACT_COPY.field_task_name,
    });
    await userEvent.clear(name);
    await userEvent.type(name, "Book the bus");
    await userEvent.click(screen.getByRole("radio", { name: "Photo" }));
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      task: { title: "Book the bus", proof_kind: "photo" },
    });
  });

  it("puts a repeat first among its facts, and Edit can turn it off (#6692)", async () => {
    render(
      <Turn
        proposal={proposed({
          task: {
            ...TASK,
            // A Wednesday.
            due_date: "2099-11-11",
            recurrence_rule:
              "FREQ=WEEKLY;INTERVAL=1;BYDAY=WE;TZID=America/New_York",
          } as Task,
        })}
      />,
    );
    expect(screen.getByText("Every Wednesday")).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.edit));
    await userEvent.click(
      screen.getByRole("radio", { name: REPEAT_PRESET_LABELS.NONE }),
    );
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      task: { recurrence_rule: null },
    });
  });

  it("says who is missing before it can be created", async () => {
    render(
      <Turn proposal={proposed({ task: { ...TASK, assignee_id: null } })} />,
    );
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).not.toHaveBeenCalled();
    expect(screen.getByText(ACT_COPY.need_assignee)).toBeInTheDocument();
  });
});

describe("a points card", () => {
  it("names the change, lists the members, and sends the one taken off", async () => {
    render(<Turn proposal={proposed({ points: POINTS })} />);
    expect(screen.getByText("Give 5 points to 2 members")).toBeInTheDocument();
    await userEvent.click(named(`${ACT_COPY.remove_member} Sam Lee`));
    expect(screen.getByText("Give 5 points to 1 member")).toBeInTheDocument();
    await userEvent.click(named("Give 5 points"));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      points: { target_user_ids: [JORDAN] },
    });
  });

  it("turns its amount and reason into fields on Edit", async () => {
    render(<Turn proposal={proposed({ points: POINTS })} />);
    await userEvent.click(named(ACT_COPY.edit));
    const amount = screen.getByRole("textbox", { name: ACT_COPY.field_amount });
    await userEvent.clear(amount);
    await userEvent.type(amount, "-2");
    expect(
      screen.getByText("Take 2 points away from 2 members"),
    ).toBeInTheDocument();
  });
});

describe("a points card in the chapter's word (#7551)", () => {
  it("names the change, its action and its title in it, one and many", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    render(<Turn proposal={proposed({ points: { ...POINTS, amount: 1 } })} />);
    expect(screen.getByText("Give 1 merit to 2 members")).toBeInTheDocument();
    expect(
      screen.getByText("2 merits in all, in 2 separate changes."),
    ).toBeInTheDocument();
    expect(named("Give 1 merit")).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.edit));
    expect(
      screen.getByRole("textbox", { name: "Merits each" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/points/)).toBeNull();
  });
});

describe("how a card ends", () => {
  it("folds a dismissed card to its struck line, from the ···", async () => {
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(
      screen.getByRole("button", { name: /More for Book the formal bus/ }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: ACT_COPY.dismiss }),
    );
    expect(state.dismiss).toHaveBeenCalledWith("s-1");
    const fold = screen.getByTestId("ask-card-fold");
    expect(fold).toHaveTextContent(ACT_COPY.cancelled);
    expect(within(fold).getByText("Book the formal bus")).toHaveClass(
      "fr:line-through",
    );
  });

  it("says a card that stopped waiting is gone, and still what it was about", async () => {
    state.accept.mockRejectedValue({ code: "ai.suggestion.expired" });
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(named(ACT_COPY.create_task));
    const fold = screen.getByTestId("ask-card-fold");
    expect(fold).toHaveTextContent(ACT_COPY.gone);
    expect(fold).toHaveTextContent("Book the formal bus");
  });

  it("while deciding, dims only the named action, hides the ···, and takes no second press", async () => {
    let finish: (value: unknown) => void = () => undefined;
    state.accept.mockReturnValue(new Promise((done) => (finish = done)));
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(named(ACT_COPY.create_task));
    expect(named(ACT_COPY.create_task)).toHaveAttribute("aria-busy", "true");
    expect(named(ACT_COPY.edit)).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: /More for Book the formal bus/ }),
    ).toBeNull();
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).toHaveBeenCalledTimes(1);
    await act(async () => finish({ result: null }));
    expect(screen.getByTestId("ask-card-fold")).toHaveTextContent(
      ACT_COPY.done_task,
    );
  });

  it("shows the notes beside a card: a name read as someone, and the asker left off (#6702)", () => {
    render(
      <Turn
        proposal={
          {
            ...proposed({ points: POINTS }),
            notes: [
              { type: "matched_name", name: "Jord", user_ids: [JORDAN] },
              { type: "self_left_out" },
            ],
          } as unknown as ActResponse
        }
      />,
    );
    expect(
      screen.getByText(
        '"Jord" was read as Jordan Ellis. Check that is who you meant.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(ACT_COPY.self_left_out)).toBeInTheDocument();
  });

  it("keeps the card with the refusal in its words", async () => {
    state.accept.mockRejectedValue({ code: "ai.suggestion.incomplete" });
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(named(ACT_COPY.create_task));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: ACT_COPY.refused_confirm["ai.suggestion.incomplete"],
      }),
    );
    expect(named(ACT_COPY.create_task)).toBeInTheDocument();
  });
});

describe("the other answers a request gets", () => {
  it("asks which event, and sends the pick", async () => {
    const next = proposed({ points: POINTS });
    state.audience.mockResolvedValue(next);
    const onProposal = vi.fn();
    render(
      <Turn
        onProposal={onProposal}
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
    expect(screen.getByText(ACT_COPY.pick_event)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Chapter/ }));
    expect(state.audience).toHaveBeenCalledWith({
      eventId: "e-9",
      amount: 5,
      reason: "Came",
      keepEarlier: true,
    });
    expect(onProposal).toHaveBeenCalledWith(next);
  });

  it("says what it can do instead, and what was left unsaid", () => {
    const { rerender } = render(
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
    expect(screen.getByText(ACT_COPY.no_action)).toBeInTheDocument();
    expect(
      screen.getByText(ACT_COPY.action_labels.create_task),
    ).toBeInTheDocument();
    rerender(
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
    expect(screen.getByText(ACT_COPY.missing.title)).toBeInTheDocument();
  });
});

describe("AskAnswerCards", () => {
  const ids = ["s-1", "s-2"];

  it("holds a card's place while the list is read, and says when it couldn't be", () => {
    state.cards = { byId: new Map(), settled: false, failed: false };
    const { container, rerender } = render(
      <AskAnswerCards ids={ids} ended={{}} onEnded={() => undefined} />,
    );
    expect(container.querySelectorAll("[aria-busy='true']")).toHaveLength(2);
    state.cards = { byId: new Map(), settled: false, failed: true };
    rerender(<AskAnswerCards ids={ids} ended={{}} onEnded={() => undefined} />);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    // A card that may still wait is never folded: it can be read again.
    expect(screen.queryByTestId("ask-card-fold")).toBeNull();
    state.retry.mockClear();
    fireEvent.click(
      screen.getAllByRole("button", { name: ASK_CARDS_COPY.retry })[0]!,
    );
    expect(state.retry).toHaveBeenCalledTimes(1);
  });

  it("folds each of a two-card answer's missing cards with what became of it (#7740)", () => {
    state.cards = {
      byId: new Map(),
      settled: true,
      failed: false,
      ends: new Map([
        ["s-1", "accepted"],
        ["s-2", "expired"],
      ]),
    };
    render(<AskAnswerCards ids={ids} ended={{}} onEnded={() => undefined} />);
    const folds = screen.getAllByTestId("ask-card-fold");
    expect(folds[0]).toHaveTextContent(ACT_COPY.gone_accepted);
    expect(folds[1]).toHaveTextContent(ACT_COPY.gone_expired);
  });

  it("draws each waiting card, folds one that ended, and calls one no longer held gone", async () => {
    state.cards = {
      byId: new Map([["s-1", suggestion({ task: TASK })]]),
      settled: true,
      failed: false,
    };
    const ended: Record<string, AskCardEnd> = {};
    const onEnded = vi.fn();
    render(<AskAnswerCards ids={ids} ended={ended} onEnded={onEnded} />);
    expect(
      screen.getByRole("region", { name: "Book the formal bus" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("ask-card-fold")).toHaveTextContent(
      ACT_COPY.gone,
    );
    await userEvent.click(named(ACT_COPY.create_task));
    expect(onEnded).toHaveBeenCalledWith("s-1", {
      resolution: expect.objectContaining({
        kind: "done",
        line: ACT_COPY.done_task,
      }),
      headline: "Book the formal bus",
    });
  });
});
