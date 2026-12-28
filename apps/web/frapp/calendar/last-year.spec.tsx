import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * This time last year's cards and forms on the web (#7811). What the forms
 * hold and when they can open is `useLastYearEventForm` and
 * `useLastYearSuggestion`'s (`last-year-suggestions.hook.spec.tsx`); this
 * pins what the web draws from them.
 */
const state = vi.hoisted(() => ({
  form: { status: "loading" } as unknown,
  suggestion: { status: "loading" } as unknown,
  permissions: ["events:create", "members:view"] as string[],
  made: vi.fn(),
  push: vi.fn(),
  toasts: [] as { line: string }[],
  eventPane: vi.fn(),
  taskPane: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@repo/hooks", () => ({
  useMemberDisplayNames: vi.fn(),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/last-year-suggestions", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/last-year-suggestions")
  >()),
  useLastYearEventForm: () => state.form,
  useLastYearSuggestion: () => state.suggestion,
  useLastYearDecide: () => ({
    pending: null,
    alreadyPlanned: vi.fn(async () => ({ ok: true, line: "Noted" })),
    notThisYear: vi.fn(async () => ({ ok: true, line: "Skipped" })),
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
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string }) => state.toasts.push(message),
  ),
}));

import {
  LastYearEventPlace,
  LastYearCard,
  LastYearTaskPlace,
} from "./last-year";

beforeEach(() => {
  state.form = { status: "loading" };
  state.suggestion = { status: "loading" };
  state.permissions = ["events:create", "members:view"];
  state.toasts = [];
  state.made.mockClear();
  state.push.mockClear();
  state.eventPane.mockClear();
  state.taskPane.mockClear();
});
afterEach(cleanup);

const eventRow = {
  kind: "last-year" as const,
  key: "last-year:ly-event",
  suggestionId: "ly-event",
  what: "event" as const,
  title: "Winter Formal",
  meta: "Held on December 14, 2025.",
  seed: null,
};

describe("This time last year on the web (#7811)", () => {
  it("opens Add to calendar from the card, for who may create events", async () => {
    render(<LastYearCard row={eventRow} />);
    expect(
      screen.getByRole("link", { name: /^Winter Formal/ }),
    ).toHaveAttribute("href", "/events?new=1&suggestion=ly-event");
    await userEvent.click(
      screen.getByRole("button", { name: "More for Winter Formal" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Add to calendar" }),
    ).toBeTruthy();
  });

  it("offers an officer who can't create events only the answers that dismiss it", async () => {
    state.permissions = ["events:update"];
    render(<LastYearCard row={eventRow} />);
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Winter Formal" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Add to calendar" }),
    ).toBeNull();
    expect(
      screen.getByRole("menuitem", { name: "Already planned" }),
    ).toBeTruthy();
  });

  it("holds its own frame while it reads, then New event on last year's event", () => {
    const onLeave = vi.fn();
    const { rerender } = render(
      <LastYearEventPlace suggestionId="ly-event" onLeave={onLeave} />,
    );
    expect(
      screen.getByRole("status", { name: "Loading last year’s suggestion" }),
    ).toBeTruthy();
    state.form = {
      status: "ready",
      template: { draft: { name: "Winter Formal 2026" } },
      made: state.made,
    };
    rerender(<LastYearEventPlace suggestionId="ly-event" onLeave={onLeave} />);
    expect(screen.getByText("New event")).toBeTruthy();
    const props = state.eventPane.mock.calls.at(-1)![0] as {
      onCreated: (id: string | null) => void;
    };
    props.onCreated("ev-new");
    expect(state.made).toHaveBeenCalledWith("ev-new");
    expect(state.toasts).toContainEqual({ line: "Added to the calendar" });
    expect(onLeave).toHaveBeenCalledWith("ev-new");
  });

  it("says why the form can't open, once, and leaves", () => {
    const onLeave = vi.fn();
    state.form = {
      status: "failed",
      line: "That suggestion was already decided.",
    };
    render(<LastYearEventPlace suggestionId="ly-event" onLeave={onLeave} />);
    expect(state.toasts).toEqual([
      expect.objectContaining({ line: "That suggestion was already decided." }),
    ]);
    expect(onLeave).toHaveBeenCalledWith(null);
  });

  it("opens New task's form on last year's task, and says a failed read apart from gone", () => {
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
    render(<LastYearTaskPlace suggestionId="ly-task" onLeave={vi.fn()} />);
    expect(screen.getByText("New task")).toBeTruthy();
    expect(state.taskPane.mock.calls[0]![0]).toMatchObject({
      seed: { suggestionId: "ly-task", due: "2026-12-20" },
    });
    cleanup();
    const onLeave = vi.fn();
    state.suggestion = { status: "error" };
    render(<LastYearTaskPlace suggestionId="ly-task" onLeave={onLeave} />);
    expect(state.toasts.at(-1)?.line).toMatch(/Couldn’t load last year’s/);
    expect(onLeave).toHaveBeenCalled();
  });
});
