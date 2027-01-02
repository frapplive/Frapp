import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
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
  toasts: [] as { line: string }[],
  eventPane: vi.fn(),
  taskPane: vi.fn(),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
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

import { inShell, shown, spotOf } from "@/tests/in-shell";
import { LastYearCard, LastYearEventForm, LastYearTaskForm } from "./last-year";

/** The card in Tasks, and the form its press opens over it. */
const drawn = (card: ReactElement, form: ReactElement | null = null) =>
  inShell({
    at: "/events?view=tasks",
    draw: ({ address }) => (address === "/events?view=tasks" ? card : form),
  });
const pressed = async (card: ReactElement, form: ReactElement) => {
  drawn(card, form);
  await userEvent.click(screen.getByRole("link"));
};
/** A form that leaves does it by the browser's Back. */
const left = () =>
  waitFor(() =>
    expect(shown()).toMatchObject({
      address: "/events?view=tasks",
      over: null,
    }),
  );

beforeEach(() => {
  state.form = { status: "loading" };
  state.suggestion = { status: "loading" };
  state.permissions = ["events:create", "members:view"];
  state.toasts = [];
  state.made.mockClear();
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
    drawn(<LastYearCard row={eventRow} />);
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
    drawn(<LastYearCard row={eventRow} />);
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

  it("holds its own frame in the middle while it reads, then New event on last year's event", async () => {
    const made = vi.fn();
    const form = <LastYearEventForm suggestionId="ly-event" onCreated={made} />;
    await pressed(<LastYearCard row={eventRow} />, form);
    expect(shown().address).toBe("/events?new=1&suggestion=ly-event");
    expect(spotOf(screen.getByText("New event"))).toBe("middle");
    expect(spotOf(screen.getByRole("link", { name: /^Winter Formal/ }))).toBe(
      "side",
    );
    expect(state.eventPane).not.toHaveBeenCalled();
    cleanup();

    state.form = {
      status: "ready",
      template: { draft: { name: "Winter Formal 2026" } },
      made: state.made,
    };
    await pressed(<LastYearCard row={eventRow} />, form);
    const props = state.eventPane.mock.calls.at(-1)![0] as {
      onCreated: (id: string | null) => void;
      settle: (id: string | null) => void;
    };
    // Settling the suggestion moves nothing: the form may have gone.
    props.settle("ev-new");
    expect(made).not.toHaveBeenCalled();
    props.onCreated("ev-new");
    expect(state.made).toHaveBeenCalledWith("ev-new");
    expect(state.toasts).toContainEqual({ line: "Added to the calendar" });
    expect(made).toHaveBeenCalledWith("ev-new");
  });

  it("says why the form can't open, once, and leaves", async () => {
    state.form = {
      status: "failed",
      line: "That suggestion was already decided.",
    };
    await pressed(
      <LastYearCard row={eventRow} />,
      <LastYearEventForm suggestionId="ly-event" onCreated={vi.fn()} />,
    );
    await left();
    expect(state.toasts).toEqual([
      expect.objectContaining({ line: "That suggestion was already decided." }),
    ]);
  });

  it("opens New task beside Tasks on last year's task, and says a failed read apart from gone", async () => {
    const card = (
      <LastYearCard
        row={{ ...eventRow, what: "task", suggestionId: "ly-task" }}
      />
    );
    const form = <LastYearTaskForm suggestionId="ly-task" />;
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
    await pressed(card, form);
    expect(spotOf(screen.getByText("New task"))).toBe("side");
    expect(state.taskPane.mock.calls[0]![0]).toMatchObject({
      seed: { suggestionId: "ly-task", due: "2026-12-20" },
    });
    cleanup();
    state.suggestion = { status: "error" };
    await pressed(card, form);
    await left();
    expect(state.toasts.at(-1)?.line).toMatch(/Couldn’t load last year’s/);
  });
});
