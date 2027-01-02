import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActResponse,
  AiSuggestion,
  AskCardEnd,
  AskProposalResolution,
} from "@repo/hooks";
import { ACT_COPY, ASK_CARDS_COPY } from "@repo/validation";

/**
 * What Frapp Intelligence offers to make: each card's state, how it ends, and
 * what its Edit opens. What Confirm sends is
 * `use-ask-proposal-card`'s own spec; here it is the card that reads and the
 * presses that reach it.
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
  addItem: vi.fn(),
  removeItem: vi.fn(),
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
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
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
// card opens it with and what its Create and its arrow come to.
vi.mock("../events/event-form", () => ({
  NewEventPane: ({
    template,
    onCreated,
    settle,
  }: {
    template: { draft: { name: string; pointsInput: string }; key: string };
    onCreated: (id: string | null) => void;
    settle: (id: string | null) => void;
  }) => (
    <Pane aria-label="New event">
      <PaneHeader title="New event" />
      <p>{`Form: ${template.draft.name}, ${template.draft.pointsInput} points, ${template.key}`}</p>
      <button
        type="button"
        onClick={() => {
          onCreated("e-made");
          settle("e-made");
        }}
      >
        The form&apos;s Create
      </button>
    </Pane>
  ),
  EditEventPane: ({
    eventId,
    drafted,
    onSaved,
    settle,
  }: {
    eventId: string;
    drafted: { changes: { after: string }[]; key: string };
    onSaved: (leave: boolean) => void;
    settle: (eventId: string | null) => void;
  }) => (
    <Pane aria-label="Edit event">
      <PaneHeader title="Edit event" />
      <p>{`Form: ${eventId}, ${drafted.changes[0]!.after}, ${drafted.key}`}</p>
      {[eventId, "e-rebuilt", null].map((on) => (
        <button
          key={on}
          type="button"
          onClick={() => {
            onSaved(on !== eventId);
            settle(on);
          }}
        >
          {`The form's Save on ${on}`}
        </button>
      ))}
    </Pane>
  ),
}));
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  useAgendaItems: () => ({
    add: { mutateAsync: state.addItem },
    remove: { mutateAsync: state.removeItem },
  }),
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
// The same of New task's own (`task-form.spec.tsx`).
vi.mock("../tasks/task-form", () => ({
  AskTaskPane: ({
    openWho,
    seed,
    onCreate,
    onClose,
  }: {
    seed: {
      title: string;
      assigneeIds: string[];
      recurrenceRule?: string;
      pointReward?: number | null;
      proofKind?: string | null;
    };
    onCreate: (edits: object) => Promise<unknown>;
    openWho: boolean;
    onClose: () => void;
  }) => (
    <section aria-label="Editing">
      {openWho ? <p>Who is open</p> : null}
      <p>{`Task form: ${seed.title}, ${seed.assigneeIds.join(" ")}, ${seed.recurrenceRule ?? "once"}, ${seed.pointReward ?? 0} points, proof ${seed.proofKind ?? "none"}`}</p>
      <button
        type="button"
        onClick={() => void onCreate({ title: seed.title }).then(onClose)}
      >
        Create task
      </button>
    </section>
  ),
}));
// An event its form made is read back from the calendar.
vi.mock("@repo/hooks/shared-event", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/shared-event")>()),
  useEventAsPosted: () => ({ event: null, gone: false }),
}));
// Outside the shell there is no router to press with.
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({}),
}));
vi.mock("./report-answer-dialog", () => ({
  ReportAnswerDialog: ({ askId }: { askId: string }) => (
    <div role="dialog">{`Report ${askId}`}</div>
  ),
}));

import { forgetAskCard } from "@repo/hooks";
import { forgetCreateDrafts } from "@repo/hooks/create-drafts";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { CalendarRecord } from "../events/calendar-record";
import { partsOf, recordAt } from "../shell/opens-as";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { AskAnswerCards, AskProposalCard } from "./ask-card";
import { TaskBesideContext } from "./task-beside";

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
  attendance_line: "Cabinet required",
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

  it("adds the item to the event picked, and stays, saying so", async () => {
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
    const card = screen.getByTestId("ask-card");
    expect(
      within(card).getByText("Third floor bathroom fan"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(card).getByRole("button", { name: /^(?!More).*Work Week Day 1/ }),
    );
    await userEvent.click(
      screen.getByRole("option", { name: /Work Week Day 2/ }),
    );
    await userEvent.click(named(ACT_COPY.add_to_agenda));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      agendaEventId: dayTwo.id,
    });
    const ended = screen.getByTestId("ask-card-ended");
    expect(ended).toHaveTextContent(ACT_COPY.done_agenda);
    expect(within(ended).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringContaining(dayTwo.id),
    );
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
    const card = screen.getByTestId("ask-card");
    expect(within(card).getByText("Park on the street.")).toBeInTheDocument();
    expect(within(card).getByText("Bring ladders.")).toBeInTheDocument();
    expect(within(card).getByText("House").tagName).toBe("S");
    expect(within(card).getByText("Library")).toBeInTheDocument();
    expect(
      within(card).queryByRole("radio", { name: ACT_COPY.scope_all }),
    ).toBeNull();
    await userEvent.click(named(ACT_COPY.save_change));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    const ended = screen.getByTestId("ask-card-ended");
    expect(ended).toHaveTextContent(ACT_COPY.done_event_change);
    expect(within(ended).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringContaining(dayOne.id),
    );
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
    const card = screen.getByTestId("ask-card");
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
});

describe("an event card", () => {
  it("is the event's ticket, with its type and who the role brings in", () => {
    render(<Turn proposal={proposed({ new_event: EVENT })} />);
    const card = screen.getByRole("region", { name: "Cabinet Meeting" });
    expect(within(card).getByText("Cabinet Meeting")).toBeInTheDocument();
    expect(within(card).getByText("Cabinet meeting")).toBeInTheDocument();
    expect(card).toHaveTextContent("Chapter room");
    expect(card).toHaveTextContent("Cabinet required · 2 people");
    expect(named(ACT_COPY.create_event)).toBeInTheDocument();
    expect(named(ACT_COPY.edit)).toBeInTheDocument();
  });

  it("keeps its ticket once created, says so, and links the event", async () => {
    state.accept.mockResolvedValue({ result: { id: "e-1" } });
    render(<Turn proposal={proposed({ new_event: EVENT })} />);
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    const ended = screen.getByTestId("ask-card-ended");
    expect(ended).toHaveTextContent("Cabinet Meeting");
    expect(ended).toHaveTextContent(ACT_COPY.created);
    expect(within(ended).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringContaining("e-1"),
    );
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("with no time, asks for one and holds Create event", async () => {
    render(
      <Turn
        proposal={proposed({
          new_event: { ...EVENT, timing: "time_tbd" } as Event,
        })}
      />,
    );
    expect(screen.getByText(ACT_COPY.ask_time)).toBeInTheDocument();
    expect(named(ACT_COPY.create_event)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).not.toHaveBeenCalled();
  });

  it("asks how many points where nobody said, and sends the pick", async () => {
    render(
      <Turn
        proposal={proposed({ new_event: { ...EVENT, point_value: null } })}
      />,
    );
    expect(screen.getByText(ACT_COPY.ask_points)).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "10" }));
    expect(screen.getByTestId("ask-card")).toHaveTextContent("10 points");
    await userEvent.click(named(ACT_COPY.create_event));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      newEventPoints: 10,
    });
  });
});

/**
 * An event's form is longer than the panel has room for, so Edit opens it in
 * the middle, with the answer still at the side.
 */
describe("what an event card's Edit opens", () => {
  /** The card in the panel, over Resources. */
  const besideResources = (over: Partial<AiSuggestion>) => {
    state.cards.byId = new Map([["s-1", suggestion(over)]]);
    inShell({
      at: "/documents",
      panel: "beside",
      draw: ({ address }) => {
        const record = recordAt(address);
        return record && record.kind !== "event" ? (
          <CalendarRecord />
        ) : (
          <h1>{partsOf(address).pathname + partsOf(address).query}</h1>
        );
      },
      sidebar: () => <Turn proposal={proposed(over)} />,
    });
  };
  const page = () => screen.getByText("/documents");
  const DAY = {
    id: "e-day-1",
    name: "Work Week Day 1",
    start_time: "2099-01-09T14:00:00.000Z",
    end_time: "2099-01-09T22:00:00.000Z",
    start_date: null,
    end_date: null,
  };
  const CHANGE = {
    event: DAY,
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
  } as unknown as NonNullable<AiSuggestion["event_change"]>;

  beforeEach(() => {
    forgetCreateDrafts();
    state.permissions = ["*"];
    state.addItem.mockReset().mockResolvedValue({});
  });

  it("opens New event filled in from the card, alone in the middle, with the arrow to the page", async () => {
    besideResources({ new_event: { ...EVENT, point_value: null } });
    await userEvent.click(named("5"));
    await userEvent.click(named(ACT_COPY.edit));
    const form = await screen.findByText(
      "Form: Cabinet Meeting, 5 points, ask:s-1",
    );
    expect(spotOf(form)).toBe("middle");
    expect(spotOf(page())).toBeNull();
    expect(screen.getByTestId("ask-card")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Back to/ }));
    await waitFor(() => expect(spotOf(page())).toBe("middle"));
    expect(screen.getByTestId("ask-card")).toBeInTheDocument();
  });

  it("records the event the form made, and says so on the card", async () => {
    besideResources({ new_event: EVENT });
    await userEvent.click(named(ACT_COPY.edit));
    await userEvent.click(
      await screen.findByRole("button", { name: "The form's Create" }),
    );
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      newEventId: "e-made",
    });
    expect(await screen.findByTestId("ask-card-ended")).toHaveTextContent(
      ACT_COPY.created,
    );
    expect(shown().address).toBe("/events?event=e-made");
  });

  it("opens a drafted change in the event's own form, and Save there ends the card", async () => {
    besideResources({ event_change: CHANGE });
    await userEvent.click(named(ACT_COPY.edit));
    const form = await screen.findByText(
      "Form: e-day-1, Grad work party, ask:s-1",
    );
    expect(spotOf(form)).toBe("middle");
    await userEvent.click(named("The form's Save on e-day-1"));
    // The server makes the change itself on a yes, which the form just did.
    expect(state.accept).not.toHaveBeenCalled();
    expect(state.dismiss).toHaveBeenCalledWith("s-1");
    expect(await screen.findByTestId("ask-card-ended")).toHaveTextContent(
      ACT_COPY.done_event_change,
    );
    await waitFor(() => expect(shown().address).toBe("/documents"));
  });

  it("leads from the card to the event the save is on, or to the calendar", async () => {
    for (const [on, to] of [
      ["e-rebuilt", "/events?event=e-rebuilt"],
      ["null", "/events"],
    ]) {
      cleanup();
      forgetAskCard("s-1");
      besideResources({ event_change: CHANGE });
      await userEvent.click(named(ACT_COPY.edit));
      await userEvent.click(
        await screen.findByRole("button", { name: `The form's Save on ${on}` }),
      );
      const ended = await screen.findByTestId("ask-card-ended");
      await userEvent.click(within(ended).getByRole("link"));
      await waitFor(() => expect(shown().address).toBe(to));
    }
  });

  it("opens drafted agenda items to put right, and adds the ones kept", async () => {
    besideResources({
      agenda_items: { items: ["Budget", "Formal"], events: [DAY] },
    } as unknown as Partial<AiSuggestion>);
    await userEvent.click(named(ACT_COPY.edit));
    const first = await screen.findByDisplayValue("Budget");
    expect(spotOf(first)).toBe("middle");
    await userEvent.type(first, " vote");
    await userEvent.click(screen.getByRole("button", { name: /Formal$/ }));
    await userEvent.click(
      within(first.closest("section, form")!).getByRole("button", {
        name: ACT_COPY.add_to_agenda,
      }),
    );
    await waitFor(() => expect(shown().address).toBe("/documents"));
    expect(state.addItem.mock.calls).toEqual([
      [{ eventId: DAY.id, id: expect.any(String), text: "Budget vote" }],
    ]);
    expect(await screen.findByTestId("ask-card-ended")).toHaveTextContent(
      ACT_COPY.done_agenda,
    );
  });

  it("puts what was changed after some of it went on the agenda too", async () => {
    besideResources({
      agenda_items: { items: ["Budget", "Formal", "Dues"], events: [DAY] },
    } as unknown as Partial<AiSuggestion>);
    /** The event's agenda, as the two calls leave it. */
    let onIt: { id: string; text: string }[] = [];
    let offline = true;
    state.addItem.mockImplementation(async ({ id, text }) => {
      if (offline && onIt.length === 2) throw new TypeError("Failed to fetch");
      if (!onIt.some((item) => item.id === id)) onIt.push({ id, text });
    });
    state.removeItem.mockImplementation(async ({ itemId }) => {
      onIt = onIt.filter(({ id }) => id !== itemId);
    });
    await userEvent.click(named(ACT_COPY.edit));
    const second = await screen.findByDisplayValue("Formal");
    const add = within(second.closest("section, form")!).getByRole("button", {
      name: ACT_COPY.add_to_agenda,
    });
    let first: () => void = () => undefined;
    state.addItem.mockImplementationOnce(
      (item) =>
        new Promise<void>((done) => {
          onIt.push(item);
          first = done;
        }),
    );
    await userEvent.click(add);
    // Words typed while they are on their way wouldn't go with them.
    expect(second).toHaveAttribute("readonly");
    await act(async () => first());
    await waitFor(() =>
      expect(onIt.map(({ text }) => text)).toEqual(["Budget", "Formal"]),
    );
    await waitFor(() => expect(add).toBeEnabled());
    offline = false;
    await userEvent.type(second, " vote");
    await userEvent.click(add);
    await waitFor(() => expect(shown().address).toBe("/documents"));
    expect(onIt.map(({ text }) => text)).toEqual([
      "Budget",
      "Formal vote",
      "Dues",
    ]);
  });

  it("goes back to the page where the card has stopped waiting", async () => {
    besideResources({ new_event: EVENT });
    state.cards.byId = new Map();
    state.cards.ends = new Map([["s-1", "expired"]]);
    await userEvent.click(named(ACT_COPY.edit));
    await waitFor(() => expect(shown().address).toBe("/documents"));
    expect(said.toast).toHaveBeenCalled();
  });
});

describe("a task card", () => {
  it("says who and when, and creates it as it stands", async () => {
    render(<Turn proposal={proposed({ task: TASK })} />);
    expect(screen.getByTestId("ask-card")).toHaveTextContent("Jordan Ellis");
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).toHaveBeenCalledWith({ id: "s-1" });
    expect(screen.getByTestId("ask-card-ended")).toHaveTextContent(
      "Created. Jordan has been notified.",
    );
  });

  it("opens New task's form in its place on Edit, its repeat set (#6692), and its Create is the confirm", async () => {
    render(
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
    await userEvent.click(named(ACT_COPY.edit));
    expect(
      screen.getByText(
        `Task form: Book the formal bus, ${JORDAN}, FREQ=WEEKLY;BYDAY=FR, 10 points, proof photo`,
      ),
    ).toBeInTheDocument();
    await userEvent.click(named("Create task"));
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      task: { title: "Book the formal bus" },
    });
    expect(await screen.findByTestId("ask-card-ended")).toBeInTheDocument();
  });

  it("hands that form to a conversation that opens it beside its messages, and stays as it was", async () => {
    const openBeside = vi.fn();
    render(
      <TaskBesideContext value={openBeside}>
        <Turn proposal={proposed({ task: TASK as Task })} />
      </TaskBesideContext>,
    );
    await userEvent.click(named(ACT_COPY.edit));
    expect(openBeside).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestionId: "s-1",
        seed: expect.objectContaining({ title: "Book the formal bus" }),
        openWho: false,
      }),
    );
    expect(screen.queryByText(/^Task form:/)).toBeNull();
    await openBeside.mock.calls[0]![0].onCreate({ title: "Book it" });
    expect(state.accept).toHaveBeenCalledWith({
      id: "s-1",
      task: { title: "Book it" },
    });
  });

  it("asks who it is for when nobody is named, rather than creating", async () => {
    render(
      <Turn proposal={proposed({ task: { ...TASK, assignee_id: null } })} />,
    );
    await userEvent.click(named(ACT_COPY.create_task));
    expect(state.accept).not.toHaveBeenCalled();
    expect(screen.getByText(ACT_COPY.ask_who)).toBeInTheDocument();
    await userEvent.click(named(ACT_COPY.pick_someone));
    expect(screen.getByText("Who is open")).toBeInTheDocument();
    expect(
      screen.getByText(/Task form: Book the formal bus/),
    ).toBeInTheDocument();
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
  it("folds a dismissed card to one line, from the ⋯", async () => {
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(
      screen.getByRole("button", { name: /More for Book the formal bus/ }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: ACT_COPY.dismiss }),
    );
    expect(state.dismiss).toHaveBeenCalledWith("s-1");
    const ended = screen.getByTestId("ask-card-ended");
    expect(ended).toHaveTextContent(ACT_COPY.cancelled);
    expect(ended).toHaveTextContent("Book the formal bus");
  });

  it("says a card that stopped waiting is gone, and still what it was about", async () => {
    state.accept.mockRejectedValue({ code: "ai.suggestion.expired" });
    render(<Turn proposal={proposed({ task: TASK })} />);
    await userEvent.click(named(ACT_COPY.create_task));
    const ended = screen.getByTestId("ask-card-ended");
    expect(ended).toHaveTextContent(ACT_COPY.gone);
    expect(ended).toHaveTextContent("Book the formal bus");
  });

  it("while deciding, dims only the named action, hides the ⋯, and takes no second press", async () => {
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
    expect(screen.getByTestId("ask-card-ended")).toHaveTextContent(
      ACT_COPY.created,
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
    expect(screen.queryByTestId("ask-card-ended")).toBeNull();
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
    const folds = screen.getAllByTestId("ask-card-ended");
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
    expect(screen.getByTestId("ask-card-ended")).toHaveTextContent(
      ACT_COPY.gone,
    );
    await userEvent.click(named(ACT_COPY.create_task));
    expect(onEnded).toHaveBeenCalledWith("s-1", {
      resolution: expect.objectContaining({
        kind: "done",
        line: expect.stringContaining(ACT_COPY.created),
      }),
      headline: "Book the formal bus",
    });
  });
});
