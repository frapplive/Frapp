import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACT_COPY } from "@repo/validation";
import type { ActResponse } from "./use-act";
import type { AiSuggestion } from "./use-ai-suggestions";
import {
  askCardRetry,
  useAskAgendaCard,
  useAskAnswerCards,
  useAskCardReport,
  useAskEventCard,
  useAskEndedCard,
  useAskEventChangeCard,
  useAskPointsCard,
  useAskTaskCard,
  useAskTurnCard,
  useAskWaitingCard,
  type AskCardState,
} from "./use-ask-card-views";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  cards: {
    byId: new Map<string, unknown>(),
    ends: new Map<string, string>(),
    settled: true,
    failed: false,
    retry: vi.fn(),
  },
  asked: vi.fn(),
}));
vi.mock("./use-ask-cards", () => ({
  useAskCards: (ids: string[]) => {
    state.asked(ids);
    return state.cards;
  },
}));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useViewerUserId: () => "me",
}));
vi.mock("./use-act", () => ({
  useActEventAudience: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("./use-ai-suggestions", () => ({
  useAcceptAiSuggestion: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDismissAiSuggestion: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("./use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
}));
vi.mock("./use-members", () => ({
  useChapterRoster: () => ({
    data: [{ user_id: "me" }, { user_id: "a" }, { user_id: "b" }, {}],
  }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "a" ? "Jordan Ellis" : null),
    typistLabelFor: (id: string) => (id === "b" ? "Someone" : null),
  }),
}));

let ids = 0;
/** A card with its own id, since what is typed on one is kept by it. */
const suggestion = (over: object): AiSuggestion =>
  ({
    id: `s-${(ids += 1)}`,
    kind: "act",
    task: null,
    points: null,
    new_event: null,
    ...over,
  }) as unknown as AiSuggestion;
const confirm = vi.fn(async () => {});
const card = { confirm, busy: false } as unknown as AskCardState["card"];

const POINTS = {
  amount: 5,
  reason: "Philanthropy",
  target_user_ids: ["a"],
};
const EVENT = {
  name: "Cabinet Meeting",
  start_time: "2026-12-07T23:00:00.000Z",
  end_time: "2026-12-08T00:00:00.000Z",
  event_type_id: "type-1",
  point_value: 2,
  attendance: null,
  attendance_line: "Nobody yet",
  recurrence_rule: null,
};
const proposal = (over: object) =>
  ({ notes: [], available_actions: [], ...over }) as unknown as ActResponse;

beforeEach(() => {
  confirm.mockClear();
  state.permissions = [];
  state.asked.mockClear();
  state.cards = {
    byId: new Map(),
    ends: new Map(),
    settled: true,
    failed: false,
    retry: vi.fn(),
  };
});

describe("a turn's own card", () => {
  const turn = (
    given: ActResponse,
    resolution: Parameters<typeof useAskTurnCard>[0]["resolution"] = null,
  ) => {
    const onResolved = vi.fn();
    const { result } = renderHook(() =>
      useAskTurnCard({
        proposal: given,
        resolution,
        onProposal: vi.fn(),
        onResolved,
      }),
    );
    return { view: result.current.view, onResolved };
  };
  const proposed = proposal({
    status: "proposed",
    suggestion: suggestion({ points: POINTS }),
  });

  it("waits on what was proposed, and records each way it ends", () => {
    const { view, onResolved } = turn(proposed);
    if (view.kind !== "card") throw new Error(view.kind);
    const shown = view.card.suggestion;
    view.card.ends.onDone("Done", "events", { id: "e-1" });
    expect(onResolved).toHaveBeenLastCalledWith({
      kind: "done",
      line: "Done",
      page: "events",
      id: "e-1",
    });
    view.card.ends.onCancelled(shown);
    expect(onResolved).toHaveBeenLastCalledWith({ kind: "cancelled", shown });
    view.card.ends.onGone(shown);
    expect(onResolved).toHaveBeenLastCalledWith({ kind: "gone", shown });
  });

  it("folds once it ended, whatever was proposed", () => {
    const { view } = turn(proposed, { kind: "gone" });
    if (view.kind !== "fold") throw new Error(view.kind);
    expect(view.end.headline).toEqual(expect.any(String));
    expect(view.end.resolution).toEqual({ kind: "gone" });
  });

  it("asks which event, says what it can do, or says what is missing", () => {
    const events = [{ id: "e-1", name: "Formal" }];
    expect(
      turn(proposal({ status: "needs_event", event_choice: { events } })).view,
    ).toMatchObject({ kind: "pickEvent", events, busy: false });
    const can = turn(
      proposal({
        status: "no_action",
        available_actions: ["create_task", "???"],
      }),
    ).view;
    if (can.kind !== "noAction") throw new Error(can.kind);
    expect(can.labels).toHaveLength(1);
    const unclear = turn(proposal({ status: "unclear", missing: [] })).view;
    expect(unclear).toMatchObject({ kind: "missing" });
  });
});

describe("the cards under an answer", () => {
  const under = (
    list: string[],
    ended: Parameters<typeof useAskAnswerCards>[0]["ended"] = {},
  ) => {
    const onEnded = vi.fn();
    const { result } = renderHook(() =>
      useAskAnswerCards({
        ids: list,
        notes: { "p-1": [{ type: "asker_left_off" }] } as never,
        ended,
        onEnded,
      }),
    );
    return { cards: result.current.cards, onEnded };
  };

  it("reads only the cards still waiting, and records an end by the card's id", () => {
    state.cards.byId.set("p-1", suggestion({ points: POINTS }));
    const end = { headline: "Old", resolution: { kind: "gone" as const } };
    const { cards, onEnded } = under(["p-0", "p-1"], { "p-0": end });
    expect(state.asked).toHaveBeenLastCalledWith(["p-1"]);
    expect(cards[0]).toEqual({ id: "p-0", kind: "fold", end });
    const waiting = cards[1];
    if (waiting?.kind !== "card") throw new Error(waiting?.kind);
    expect(waiting.card.notes).toHaveLength(1);
    const { suggestion: shown } = waiting.card;
    waiting.card.ends.onGone(shown);
    expect(onEnded).toHaveBeenCalledWith("p-1", {
      headline: expect.any(String),
      resolution: { kind: "gone", shown },
    });
  });

  it("never calls a card gone before the read settles", () => {
    state.cards.settled = false;
    expect(under(["p-1"]).cards[0]?.kind).toBe("reading");
    state.cards.failed = true;
    expect(under(["p-1"]).cards[0]?.kind).toBe("unread");
    // One the server already answered for is told at once.
    state.cards.ends.set("p-1", "expired");
    expect(under(["p-1"]).cards[0]).toMatchObject({
      kind: "fold",
      end: { resolution: { kind: "gone", why: "expired" } },
    });
  });

  it("folds one the server no longer holds as gone, for no reason given", () => {
    expect(under(["p-1"]).cards[0]).toEqual({
      id: "p-1",
      kind: "fold",
      end: { headline: null, resolution: { kind: "gone" } },
    });
  });
});

describe("a card that ended", () => {
  const routes = {
    ledger: "/ledger",
    standings: "/standings",
    task: (id: string) => `/task/${id}`,
    posting: (id: string) => `/posting/${id}`,
    events: "/calendar",
    event: (id: string) => `/event/${id}`,
  };
  const ended = (
    resolution: Parameters<typeof useAskEndedCard>[0]["resolution"],
  ) =>
    renderHook(() =>
      useAskEndedCard({ headline: "As asked", resolution }, routes),
    ).result.current;
  const made = (over: object, page = "tasks") =>
    ended({
      kind: "done",
      line: ACT_COPY.created,
      page,
      id: "x-1",
      shown: suggestion(over),
    });
  const TASK = { title: "Book the bus", assignee_id: "a" };

  it("that came to nothing is one line, named as it stood when it ended", () => {
    expect(ended({ kind: "gone" })).toMatchObject({
      kind: "line",
      ended: "gone",
      name: "As asked",
      link: null,
    });
    const shown = suggestion({ new_event: { ...EVENT, name: "Renamed" } });
    expect(ended({ kind: "cancelled", shown })).toMatchObject({
      kind: "line",
      name: "Renamed",
    });
  });

  it("keeps a made task's card, opens the task, and says who heard", () => {
    expect(made({ task: TASK })).toMatchObject({
      kind: "made",
      line: "Created. Jordan has been notified.",
      link: { href: "/task/x-1" },
    });
    expect(
      made({ task: { ...TASK, assignee_id: null, assignee_ids: ["a", "b"] } }),
    ).toMatchObject({ line: "Created. They have been notified." });
  });

  it("says nobody heard of one's own task, or of one nobody has yet", () => {
    const line = ACT_COPY.created;
    expect(made({ task: { ...TASK, assignee_id: "me" } })).toMatchObject({
      line,
    });
    expect(
      made({ task: { ...TASK, assignee_id: null, audience: "someone" } }),
    ).toMatchObject({ line, link: { href: "/posting/x-1" } });
  });

  it("says an event's guests heard, not of one only on the calendar", () => {
    expect(made({ new_event: EVENT }, "events")).toMatchObject({
      line: `${ACT_COPY.created} ${ACT_COPY.told_invited}`,
      link: { href: "/event/x-1" },
    });
    expect(
      made({ new_event: { ...EVENT, calendar_only: true } }, "events"),
    ).toMatchObject({ line: ACT_COPY.created });
  });

  it("reads an event its form made by its id, as nothing was kept of it", () => {
    expect(
      ended({
        kind: "done",
        line: ACT_COPY.created,
        page: "events",
        id: "e-9",
      }),
    ).toMatchObject({ kind: "event", eventId: "e-9", name: "As asked" });
  });

  it("sends points to the ledger only for a member who may see everyone's", () => {
    const points = { kind: "done", line: "Given", page: "points" } as never;
    const mine = ended(points).link?.href;
    state.permissions = ["points:view_all"];
    expect(ended(points).link?.href).toBe("/ledger");
    expect(mine).not.toBe("/ledger");
  });
});

describe("a waiting card", () => {
  it("names a member as the timeline does, and only a stranger as gone", () => {
    const { nameOf } = renderHook(() =>
      useAskWaitingCard({
        suggestion: suggestion({ points: POINTS }),
        notes: [],
        ends: {} as never,
      }),
    ).result.current;
    expect(nameOf("a")).toBe("Jordan Ellis");
    expect(nameOf("b")).toBe("Someone");
    expect(nameOf("x")).toBe(ACT_COPY.former_member);
  });

  it("repeats the press that failed", () => {
    const [dismiss, again] = [vi.fn(), vi.fn()];
    const failed = (of: "dismiss" | "confirm") => ({ of }) as never;
    expect(askCardRetry(failed("dismiss"), dismiss, again)).toBe(dismiss);
    expect(askCardRetry(failed("confirm"), dismiss, again)).toBe(again);
  });

  it("offers Report this only with Frapp Intelligence, and once", () => {
    expect(renderHook(useAskCardReport).result.current.offered).toBe(false);
    state.permissions = ["ai:use"];
    const { result } = renderHook(useAskCardReport);
    expect(result.current).toMatchObject({ offered: true, reported: false });
    act(() => result.current.onReported());
    expect(result.current.reported).toBe(true);
  });
});

describe("a points card", () => {
  const open = (points: object = POINTS) => {
    const given = suggestion({ points });
    return renderHook(() => useAskPointsCard({ suggestion: given, card }));
  };

  it("offers everyone but the asker and those already on it", () => {
    const { result } = open();
    expect(result.current.addable).toEqual(["b"]);
    act(() => result.current.remove("a"));
    expect(result.current.addable).toEqual(["a", "b"]);
  });

  it("holds Confirm with nobody on it, until someone is added", async () => {
    const { result } = open();
    act(() => result.current.remove("a"));
    await act(() => result.current.confirm());
    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.flagged).toBe(true);
    act(() => result.current.add("b"));
    expect(result.current.flagged).toBe(false);
    await act(() => result.current.confirm());
    expect(confirm).toHaveBeenCalledWith(
      { points: expect.objectContaining({ target_user_ids: ["b"] }) },
      ["b"],
    );
  });

  it("says a refused amount by its own field, and typing clears it", async () => {
    const { result } = open();
    act(() => result.current.edit());
    act(() => result.current.amount.type("abc"));
    await act(() => result.current.confirm());
    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.amount.problem).not.toBeNull();
    expect(result.current.reason.problem).toBeNull();
    act(() => result.current.amount.type("7"));
    expect(result.current.amount.problem).toBeNull();
    act(() => result.current.reason.type(""));
    await act(() => result.current.confirm());
    expect(result.current.reason.problem).not.toBeNull();
    act(() => result.current.reason.type("Service"));
    expect(result.current.reason.problem).toBeNull();
  });

  it("turns into taking points as the amount goes below zero", () => {
    const { result } = open();
    expect(result.current.action).toBe("Give 5 points");
    act(() => result.current.edit());
    act(() => result.current.amount.type("-5"));
    expect(result.current.action).toBe("Take away 5 points");
    expect(result.current.shown.points?.amount).toBe(-5);
  });

  it("keeps who was taken off when the card is drawn again", () => {
    const given = suggestion({ points: POINTS });
    const draw = () =>
      renderHook(() => useAskPointsCard({ suggestion: given, card }));
    const first = draw();
    act(() => first.result.current.remove("a"));
    first.unmount();
    expect(draw().result.current.targets).toEqual([]);
  });
});

describe("a task card", () => {
  const TASK = {
    title: "Book the bus",
    description: null,
    due_date: "2026-12-11",
    due_at: null,
  };
  const open = (over: object = {}) => {
    const given = suggestion({ task: { ...TASK, ...over } });
    return renderHook(() => useAskTaskCard({ suggestion: given, card })).result;
  };

  it("asks who it is for, and is not made until someone is", async () => {
    const nobody = open();
    expect(nobody.current).toMatchObject({
      needsWho: true,
      unmet: ACT_COPY.who_first,
    });
    await act(() => nobody.current.confirm());
    expect(confirm).not.toHaveBeenCalled();
    const given = open({ assignee_id: "a" });
    expect(given.current).toMatchObject({ needsWho: false, unmet: null });
    await act(() => given.current.confirm());
    expect(confirm).toHaveBeenCalledWith({});
  });

  it("opens its form on the card as it stands, whoever it is for", () => {
    expect(
      open({
        assignee_id: "a",
        point_reward: 5,
        proof_kind: "photo",
        followed_by: "role:cab",
      }).current.formSeed(),
    ).toMatchObject({
      title: "Book the bus",
      assigneeIds: ["a"],
      audience: null,
      upForGrabs: false,
      due: "2026-12-11",
      pointReward: 5,
      proofKind: "photo",
      followedBy: "role:cab",
    });
    expect(
      open({ audience: "someone", audience_role_id: "cab" }).current.formSeed(),
    ).toMatchObject({
      assigneeIds: [],
      audience: { kind: "role", id: "cab" },
      upForGrabs: true,
    });
  });
});

describe("an event card", () => {
  const open = (over: object = {}) => {
    const given = suggestion({ new_event: { ...EVENT, ...over } });
    const { result } = renderHook(() =>
      useAskEventCard({ suggestion: given, card }),
    );
    return { given, result };
  };

  it("is not made while its time is still to be decided", async () => {
    const { result } = open({ timing: "time_tbd" });
    expect(result.current).toMatchObject({
      needsTime: true,
      unmet: ACT_COPY.time_first,
    });
    await act(() => result.current.confirm());
    expect(confirm).not.toHaveBeenCalled();
    expect(open().result.current.unmet).toBeNull();
  });

  it("asks what coming is worth, and sends what is pressed", async () => {
    const { given, result } = open({ point_value: null });
    expect(result.current.unmet).toBe(ACT_COPY.points_first);
    expect(result.current.shown.new_event?.point_value).toBeNull();
    expect(result.current.points?.choices.map(({ label }) => label)).toEqual([
      "None",
      "5",
      "10",
      "25",
      "Other",
    ]);
    act(() => result.current.points?.pick("10"));
    expect(result.current).toMatchObject({
      unmet: null,
      points: { picked: "10", field: null },
      shown: { new_event: { point_value: 10 } },
    });
    expect(result.current.formSeed()).toMatchObject({
      key: `ask:${given.id}`,
      draft: { name: "Cabinet Meeting", pointsInput: "10" },
    });
    await act(() => result.current.confirm());
    expect(confirm).toHaveBeenCalledWith({ newEventPoints: 10 });
  });

  it("takes any other number typed, and says one it can't read by its field", async () => {
    const { result } = open({ point_value: null });
    act(() => result.current.points?.pick("other"));
    expect(result.current.unmet).toBe(ACT_COPY.points_first);
    act(() => result.current.points?.field?.type("lots"));
    await act(() => result.current.confirm());
    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.points?.field?.problem).not.toBeNull();
    act(() => result.current.points?.field?.type("3"));
    expect(result.current.points?.field?.problem).toBeNull();
    await act(() => result.current.confirm());
    expect(confirm).toHaveBeenCalledWith({ newEventPoints: 3 });
  });

  it("sends no points when the request named them", async () => {
    const { result } = open();
    await act(() => result.current.confirm());
    expect(confirm).toHaveBeenCalledWith({});
  });
});

describe("edits to an event on the calendar", () => {
  const events = [
    { id: "e-1", name: "Chapter", start_time: "2026-12-07T23:00:00.000Z" },
    { id: "e-2", name: "Cabinet", start_time: "2026-12-08T23:00:00.000Z" },
  ];

  it("sends the event only when another one is picked", async () => {
    const given = suggestion({
      agenda_items: { event_id: "e-1", items: ["Budget"], events },
    });
    const { result } = renderHook(() =>
      useAskAgendaCard({ suggestion: given, card }),
    );
    expect(result.current.choices).toHaveLength(2);
    await act(() => result.current.confirm());
    expect(confirm).toHaveBeenLastCalledWith({});
    act(() => result.current.pick("e-2"));
    expect(result.current.shown.agenda_items.event_id).toBe("e-2");
    await act(() => result.current.confirm());
    expect(confirm).toHaveBeenLastCalledWith({ agendaEventId: "e-2" });
  });

  it("offers no choice of one event", () => {
    const given = suggestion({
      agenda_items: {
        event_id: "e-1",
        items: ["Budget", "Formal"],
        events: events.slice(0, 1),
      },
    });
    const { result } = renderHook(() =>
      useAskAgendaCard({ suggestion: given, card }),
    );
    expect(result.current.choices).toBeNull();
    expect(result.current.pickedId).toBe("e-1");
  });

  it("sends which meetings change only for an event that repeats", async () => {
    const draw = (repeats: boolean) => {
      const given = suggestion({
        event_change: { event: events[0], scope: "instance", repeats },
      });
      return renderHook(() =>
        useAskEventChangeCard({ suggestion: given, card }),
      ).result;
    };
    const once = draw(false);
    expect(once.current.scope).toBeNull();
    await act(() => once.current.confirm());
    expect(confirm).toHaveBeenLastCalledWith({});
    const series = draw(true);
    act(() => series.current.setScope("series"));
    await act(() => series.current.confirm());
    expect(confirm).toHaveBeenLastCalledWith({ eventChangeScope: "series" });
  });
});
