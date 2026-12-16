import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * This time last year's forms on the web (#7811): Add to calendar opens New
 * event on last year's event moved to this year, and records the event it
 * became; Create task opens New task's form on last year's task. The draft
 * is `eventFormDraftLastYear`'s and the seed `lastYearTaskSeed`'s, each
 * specified where it lives.
 */
const state = vi.hoisted(() => ({
  suggestion: { status: "loading" } as unknown,
  event: undefined as unknown,
  eventError: false,
  accept: vi.fn(() => Promise.resolve()),
  toasts: [] as { line: string }[],
  eventPane: vi.fn(),
  taskPane: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@repo/hooks", () => ({
  useAcceptAiSuggestion: () => ({ mutateAsync: state.accept }),
  useEvent: () => ({ data: state.event, isError: state.eventError }),
  useMyPermissions: () => ({ data: { permissions: ["events:update"] } }),
}));
vi.mock("@repo/hooks/event-edit-target", () => ({
  editableEventOf: (read: unknown) => read ?? null,
}));
vi.mock("@repo/hooks/last-year-suggestions", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/last-year-suggestions")
  >()),
  useLastYearSuggestion: () => state.suggestion,
}));
vi.mock("@repo/chat-core/event-form", () => ({
  eventFormDraftLastYear: (event: { name: string }) => ({
    name: `${event.name} moved`,
  }),
}));
vi.mock("../events/event-form", () => ({
  NewEventPane: (props: Record<string, unknown>) => {
    state.eventPane(props);
    return <p>New event</p>;
  },
}));
vi.mock("../tasks/task-form", () => ({
  SuggestionTaskPane: (props: Record<string, unknown>) => {
    state.taskPane(props);
    return <p>New task</p>;
  },
}));
vi.mock("../ui/toast", () => ({
  toast: (message: { line: string }) => state.toasts.push(message),
}));

import { LastYearEventPlace, LastYearTaskPlace } from "./last-year";

beforeEach(() => {
  state.suggestion = { status: "loading" };
  state.event = undefined;
  state.eventError = false;
  state.toasts = [];
  state.accept.mockClear();
  state.eventPane.mockClear();
  state.taskPane.mockClear();
});
afterEach(cleanup);

const eventSuggestion = {
  status: "ready",
  item: {
    id: "ly-event",
    kind: "event",
    source: { type: "event", id: "ev-2025" },
    event: { name: "Winter Formal" },
    task: null,
  },
};

describe("This time last year's forms on the web (#7811)", () => {
  it("shows Calendar while it reads, then New event on last year's event", () => {
    const onLeave = vi.fn();
    state.suggestion = eventSuggestion;
    const { rerender } = render(
      <LastYearEventPlace
        suggestionId="ly-event"
        onLeave={onLeave}
        waiting={<p>Calendar</p>}
      />,
    );
    expect(screen.getByText("Calendar")).toBeTruthy();
    state.event = { id: "ev-2025", name: "Winter Formal 2025" };
    rerender(
      <LastYearEventPlace
        suggestionId="ly-event"
        onLeave={onLeave}
        waiting={<p>Calendar</p>}
      />,
    );
    expect(screen.getByText("New event")).toBeTruthy();
    const props = state.eventPane.mock.calls.at(-1)![0] as {
      template: { draft: { name: string } };
      onCreated: (id: string | null) => void;
    };
    expect(props.template.draft.name).toBe("Winter Formal 2025 moved");
    props.onCreated("ev-new");
    expect(state.accept).toHaveBeenCalledWith({
      id: "ly-event",
      eventId: "ev-new",
    });
    expect(state.toasts).toContainEqual({ line: "Added to the calendar" });
    expect(onLeave).toHaveBeenCalledWith("ev-new");
  });

  it("says a suggestion already decided is, and leaves", () => {
    const onLeave = vi.fn();
    state.suggestion = { status: "gone" };
    render(
      <LastYearEventPlace
        suggestionId="ly-event"
        onLeave={onLeave}
        waiting={null}
      />,
    );
    expect(state.toasts).toContainEqual({
      line: "That suggestion was already decided.",
    });
    expect(onLeave).toHaveBeenCalledWith(null);
  });

  it("says last year's event can't be read, and leaves", () => {
    const onLeave = vi.fn();
    state.suggestion = eventSuggestion;
    state.eventError = true;
    render(
      <LastYearEventPlace
        suggestionId="ly-event"
        onLeave={onLeave}
        waiting={null}
      />,
    );
    expect(state.toasts[0]?.line).toMatch(/Couldn’t open last year’s event/);
    expect(onLeave).toHaveBeenCalled();
  });

  it("opens New task's form on last year's task", () => {
    state.suggestion = {
      status: "ready",
      item: {
        id: "ly-task",
        kind: "task",
        source: { type: "task", id: "t-2025" },
        task: {
          title: "Book the formal venue",
          description: null,
          last_year_on: "2025-12-10",
          due_date: "2026-12-20",
        },
      },
    };
    render(
      <LastYearTaskPlace
        suggestionId="ly-task"
        onLeave={vi.fn()}
        waiting={null}
      />,
    );
    expect(screen.getByText("New task")).toBeTruthy();
    expect(state.taskPane.mock.calls[0]![0]).toMatchObject({
      seed: {
        suggestionId: "ly-task",
        title: "Book the formal venue",
        due: "2026-12-20",
      },
    });
  });
});
