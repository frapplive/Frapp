import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage as EventPageData } from "@repo/hooks/event-page";
import type { AgendaSuggestion, EventAgendaItem } from "@repo/validation";
import { EventAgenda } from "./event-agenda";

/**
 * The agenda on a meeting's page (3B9, #7283; R15Meetings): what a member
 * reads, what an editor adds, orders and removes before the start, what
 * locks from it (#6482), Suggested, and what a refused save says (#6799).
 * The real `useEventAgenda` runs; the reads and the one write it goes
 * through are stood in for at their own paths.
 */

const NOW = Date.parse("2026-12-06T18:00:00.000Z");
const BEFORE = "2026-12-06T23:48:00.000Z";
const AFTER = "2026-12-07T00:48:00.000Z";
const EARLIER = "2026-12-06T17:00:00.000Z";

const state = vi.hoisted(() => ({
  agenda: [] as EventAgendaItem[],
  changed: null as EventAgendaItem[] | null,
  onFailed: null as ((error: unknown) => void) | null,
  meetingsOn: true,
  suggestions: [] as AgendaSuggestion[],
  add: vi.fn(),
  dismiss: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/hooks/use-event-agenda", () => ({
  useEventListsEditor: (
    _id: string,
    _server: unknown,
    options: { onFailed?: (error: unknown) => void },
  ) => {
    state.onFailed = options.onFailed ?? null;
    return {
      agenda: state.agenda,
      attachments: [],
      attachmentsHidden: 0,
      saving: false,
      change: (
        _field: string,
        update: (current: EventAgendaItem[]) => EventAgendaItem[],
      ) => {
        state.changed = update(state.agenda);
      },
      flush: async () => {},
      settle: async () => {},
    };
  },
}));
vi.mock("@repo/hooks/chapter-gates", () => ({
  useMeetingsOn: () => state.meetingsOn,
}));
vi.mock("@repo/hooks/use-agenda-suggestions", () => ({
  useAgendaSuggestions: () => ({
    suggestions: state.suggestions,
    aiAvailable: false,
    loading: false,
    writing: false,
    refreshFailed: false,
    refresh: () => {},
  }),
  useAgendaSuggestionActions: () => ({
    add: state.add,
    dismiss: state.dismiss,
    adding: false,
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u-tess" ? "Tess Vaughn" : null),
  }),
}));
vi.mock("@repo/hooks/use-user", () => ({
  useViewerUserId: () => "u-me",
}));
vi.mock("@repo/hooks/use-now", () => ({
  useNow: () => NOW,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("../ui/toast", () => ({ toast: state.toast }));

type Ready = Extract<EventPageData, { status: "ready" }>;

function page(canEdit: boolean, start = BEFORE): Ready {
  return {
    status: "ready",
    event: {
      id: "e1",
      name: "Chapter",
      start_time: start,
      end_time: AFTER,
    } as unknown as Ready["event"],
    canEdit,
  } as Ready;
}

const ITEMS: EventAgendaItem[] = [
  {
    id: "a1",
    text: "Whether seniors keep their parking spots",
    done: false,
    tabled_from: {
      meeting_id: "m0",
      start_time: "2026-11-29T12:00:00.000Z",
      times: 1,
    },
  },
  { id: "a2", text: "Spring housing forms", done: false, added_by: "u-tess" },
  { id: "a3", text: "Quiet hours during finals", done: false, added_by: "u-me" },
];

beforeEach(() => {
  state.agenda = ITEMS;
  state.changed = null;
  state.meetingsOn = true;
  state.suggestions = [];
  state.add.mockReset().mockResolvedValue(undefined);
  state.dismiss.mockReset().mockResolvedValue(undefined);
  state.toast.mockReset();
});
afterEach(cleanup);

const list = (name: string) => screen.getByRole("list", { name });

describe("a meeting's agenda", () => {
  it("reads as a numbered list with where each item came from, for a member", () => {
    render(<EventAgenda page={page(false)} />);
    const rows = within(list("Agenda")).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain("1.");
    expect(rows[0]!.textContent).toMatch(/Tabled from .*November 29/);
    expect(rows[1]!.textContent).toContain("Added by Tess Vaughn");
    expect(rows[2]!.textContent).toContain("Added by you");
    // No grips, no add line, no Suggested and no menu.
    expect(screen.queryByRole("button", { name: /^Reorder/ })).toBeNull();
    expect(screen.queryByPlaceholderText("Add an item")).toBeNull();
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });

  it("draws nothing for a member when the agenda is empty", () => {
    state.agenda = [];
    const { container } = render(<EventAgenda page={page(false)} />);
    expect(container.textContent).toBe("");
  });

  it("lets an editor add an item as the list's last row", async () => {
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    const field = screen.getByRole("textbox", { name: "Add an agenda item" });
    await user.type(field, "Who is driving to formal{Enter}");
    expect(state.changed?.at(-1)).toMatchObject({
      text: "Who is driving to formal",
      done: false,
    });
    expect(state.changed?.at(-1)?.section).toBeUndefined();
    // Enter keeps the caret for the next one, the field emptied.
    expect((field as HTMLInputElement).value).toBe("");
  });

  it("removes and nests from a row's menu", async () => {
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    await user.click(
      screen.getByRole("button", { name: 'More for Spring housing forms' }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Indent" }));
    expect(state.changed?.find((item) => item.id === "a2")?.indented).toBe(
      true,
    );
    await user.click(
      screen.getByRole("button", { name: "More for Quiet hours during finals" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
    expect(state.changed?.map((item) => item.id)).toEqual(["a1", "a2"]);
  });

  it("moves a row a step with its grip's arrow keys, and says where it landed", async () => {
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    screen.getByRole("button", { name: "Reorder Spring housing forms" }).focus();
    await user.keyboard("{ArrowUp}");
    expect(state.changed?.map((item) => item.id)).toEqual(["a2", "a1", "a3"]);
    expect(screen.getByText("Spring housing forms, 1 of 3")).toBeTruthy();
  });

  it("nests a row with Ctrl+] on its grip, and says so", async () => {
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    screen.getByRole("button", { name: "Reorder Spring housing forms" }).focus();
    await user.keyboard("{Control>}]{/Control}");
    expect(state.changed?.find((item) => item.id === "a2")?.indented).toBe(true);
    expect(
      screen.getByText("Spring housing forms, indented under the item above"),
    ).toBeTruthy();
  });

  it("locks the agenda's own items once the meeting starts: checked off or tabled", async () => {
    state.agenda = [
      { ...ITEMS[0]!, done: true },
      { ...ITEMS[1]!, tabled: true },
      ITEMS[2]!,
    ];
    const user = userEvent.setup();
    render(<EventAgenda page={page(true, EARLIER)} />);
    expect(screen.getByText("1 of 2 done · 1 tabled")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Add an agenda item" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Reorder/ })).toBeNull();
    // The tabled item wears its mark in place of a box.
    expect(screen.getByText("Tabled")).toBeTruthy();
    await user.click(
      screen.getByRole("checkbox", { name: "Quiet hours during finals" }),
    );
    expect(state.changed?.find((item) => item.id === "a3")?.done).toBe(true);
    await user.click(
      screen.getByRole("button", { name: "More for Quiet hours during finals" }),
    );
    expect(screen.queryByRole("menuitem", { name: "Remove" })).toBeNull();
    await user.click(await screen.findByRole("menuitem", { name: "Mark tabled" }));
    expect(state.changed?.find((item) => item.id === "a3")?.tabled).toBe(true);
    // New business stays open all meeting.
    await user.type(
      screen.getByRole("textbox", { name: "Add a New business item" }),
      "Spring formal date{Enter}",
    );
    expect(state.changed?.at(-1)).toMatchObject({
      text: "Spring formal date",
      section: "new_business",
    });
  });

  it("offers Suggested to an editor before the start, with Add and Dismiss", async () => {
    state.suggestions = [
      {
        id: "s1",
        kind: "minutes",
        text: "A photographer for the composite retake",
        tabled_from: null,
        from_minutes: { meeting_id: "m0", start_time: "2026-11-29T12:00:00.000Z" },
        source_meeting_id: "m0",
        reason: null,
      },
    ];
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    const suggested = screen.getByRole("region", { name: "Suggested" });
    expect(within(suggested).getByText(/From the minutes of .*November 29/)).toBeTruthy();
    await user.click(
      within(suggested).getByRole("button", {
        name: 'Add "A photographer for the composite retake" to the agenda',
      }),
    );
    expect(state.add).toHaveBeenCalledWith("s1");
    await user.click(
      within(suggested).getByRole("button", {
        name: 'Dismiss "A photographer for the composite retake"',
      }),
    );
    expect(state.dismiss).toHaveBeenCalledWith("s1");
  });

  it("offers no Suggested once the chapter keeps no minutes", () => {
    state.meetingsOn = false;
    state.suggestions = [
      {
        id: "s1",
        kind: "ai",
        text: "Spring budget",
        tabled_from: null,
        from_minutes: null,
        source_meeting_id: null,
        reason: "Came up last week",
      },
    ];
    render(<EventAgenda page={page(true)} />);
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.queryByText("New business")).toBeNull();
  });

  it("says another officer saved first when the replay gives up (#6799)", () => {
    render(<EventAgenda page={page(true)} />);
    act(() => state.onFailed?.({ code: "event.agenda_stale" }));
    expect(state.toast).toHaveBeenCalledWith({
      line: "Someone else changed this agenda at the same time. Check it and try your change again.",
    });
    act(() => state.onFailed?.({ code: "event.agenda_locked" }));
    expect(state.toast).toHaveBeenLastCalledWith({
      line: "The meeting has started, so its agenda can only be checked off now.",
    });
  });
});
