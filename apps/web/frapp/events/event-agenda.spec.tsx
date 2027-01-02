import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENDA_BEFORE,
  AGENDA_EARLIER as EARLIER,
  agendaPageFixture as page,
} from "@repo/hooks/event-agenda-fixtures";
import type { AgendaSuggestion, EventAgendaItem } from "@repo/validation";
import { inShell, spotOf } from "@/tests/in-shell";
import { EventAgenda } from "./event-agenda";

/**
 * The agenda on a meeting's page (3B9, #7283; R15Meetings): what a member
 * reads, what an editor adds, orders and removes before the start, what
 * locks from it (#6482), Suggested, and what a refused save says (#6799).
 * The real `useEventAgenda` runs; the reads and the one write it goes
 * through are stood in for at their own paths.
 */

const state = vi.hoisted(() => ({
  agenda: [] as EventAgendaItem[],
  changed: null as EventAgendaItem[] | null,
  onFailed: null as ((error: unknown) => void) | null,
  meetingsOn: true,
  suggestions: [] as AgendaSuggestion[],
  add: vi.fn(),
  dismiss: vi.fn(),
  memberAdd: vi.fn(),
  memberRemove: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/hooks/use-event-agenda", async () =>
  (await import("@repo/hooks/event-agenda-fixtures")).agendaEditorMock(state),
);
vi.mock("@repo/hooks/channel-meeting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/channel-meeting")>()),
  ...(await import("@repo/hooks/event-agenda-fixtures")).agendaItemsMock(state),
}));
vi.mock("@repo/hooks/chapter-gates", async () =>
  (await import("@repo/hooks/event-agenda-fixtures")).agendaGatesMock(state),
);
vi.mock("@repo/hooks/use-agenda-suggestions", async () =>
  (await import("@repo/hooks/event-agenda-fixtures")).agendaSuggestionsMock(
    state,
  ),
);
vi.mock("@repo/hooks/use-members", async () => ({
  ...(await import("@repo/hooks/event-agenda-fixtures")).agendaMembersMock,
}));
vi.mock("@repo/hooks/use-user", () => ({
  useViewerUserId: () => "u-me",
}));
vi.mock("@repo/hooks/use-now", async () => {
  const { AGENDA_NOW } = await import("@repo/hooks/event-agenda-fixtures");
  return { useNow: () => AGENDA_NOW };
});
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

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
  {
    id: "a3",
    text: "Quiet hours during finals",
    done: false,
    added_by: "u-me",
  },
];

beforeEach(() => {
  state.agenda = ITEMS;
  state.changed = null;
  state.memberAdd.mockReset();
  state.memberRemove.mockReset();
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
    // No grips and no Suggested; the only menu is on the member's own item.
    expect(screen.queryByRole("button", { name: /^Reorder/ })).toBeNull();
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^More for/ })).toHaveLength(
      1,
    );
  });

  it("lets anyone invited add an item before the start, as themselves (#7689)", async () => {
    const user = userEvent.setup();
    state.agenda = [];
    render(<EventAgenda page={page(false)} />);
    const field = screen.getByRole("textbox", { name: "Add an agenda item" });
    await user.type(field, "Mic stands for the studio{Enter}");
    expect(state.memberAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: "e1",
        text: "Mic stands for the studio",
      }),
      expect.anything(),
    );
    // Never through the editor's whole-agenda save.
    expect(state.changed).toBeNull();
  });

  it("draws nothing for a member once an empty agenda's meeting has started", () => {
    state.agenda = [];
    const { container } = render(<EventAgenda page={page(false, EARLIER)} />);
    expect(container.textContent).toBe("");
  });

  it("draws no empty list over New business for an editor then", () => {
    state.agenda = [];
    render(<EventAgenda page={page(true, EARLIER)} />);
    expect(screen.queryByRole("list", { name: "Agenda" })).toBeNull();
    expect(screen.getByLabelText("Add a New business item")).toBeVisible();
  });

  it("offers no agenda at a study session, and still shows one that has items (#8758)", () => {
    const session = { ...page(true), studySession: true };
    state.agenda = [];
    const { container } = render(<EventAgenda page={session} />);
    expect(container.textContent).toBe("");
    cleanup();
    state.agenda = ITEMS;
    render(<EventAgenda page={session} />);
    expect(within(list("Agenda")).getAllByRole("listitem")).toHaveLength(3);
  });

  it("opens the message an item came from beside the meeting", async () => {
    state.agenda = [
      {
        id: "a9",
        text: "New pop filter",
        done: false,
        added_by: "u-tess",
        from_message: { channel_id: "c1", message_id: "m1" },
      },
    ];
    inShell({
      at: "/events?event=e1",
      draw: ({ address }) =>
        address === "/events?event=e1" ? (
          <EventAgenda page={page(false)} />
        ) : (
          <p>{address}</p>
        ),
    });
    await userEvent.click(screen.getByRole("link", { name: "From chat" }));
    expect(spotOf(screen.getByText(/^\/chat\?.*m1/))).toBe("side");
    expect(spotOf(list("Agenda"))).toBe("middle");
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
      screen.getByRole("button", { name: "More for Spring housing forms" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Indent" }));
    expect(state.changed?.find((item) => item.id === "a2")?.indented).toBe(
      true,
    );
    await user.click(
      screen.getByRole("button", {
        name: "More for Quiet hours during finals",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
    expect(state.changed?.map((item) => item.id)).toEqual(["a1", "a2"]);
  });

  it("moves a row a step with its grip's arrow keys, and says where it landed", async () => {
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    screen
      .getByRole("button", { name: "Reorder Spring housing forms" })
      .focus();
    await user.keyboard("{ArrowUp}");
    expect(state.changed?.map((item) => item.id)).toEqual(["a2", "a1", "a3"]);
    expect(screen.getByText("Spring housing forms, 1 of 3")).toBeTruthy();
  });

  it("nests a row with Ctrl+] on its grip, and says so", async () => {
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    screen
      .getByRole("button", { name: "Reorder Spring housing forms" })
      .focus();
    await user.keyboard("{Control>}]{/Control}");
    expect(state.changed?.find((item) => item.id === "a2")?.indented).toBe(
      true,
    );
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
    expect(
      screen.queryByRole("textbox", { name: "Add an agenda item" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Reorder/ })).toBeNull();
    // The tabled item wears its mark in place of a box.
    expect(screen.getByText("Tabled")).toBeTruthy();
    await user.click(
      screen.getByRole("checkbox", { name: "Quiet hours during finals" }),
    );
    expect(state.changed?.find((item) => item.id === "a3")?.done).toBe(true);
    await user.click(
      screen.getByRole("button", {
        name: "More for Quiet hours during finals",
      }),
    );
    expect(screen.queryByRole("menuitem", { name: "Remove" })).toBeNull();
    await user.click(
      await screen.findByRole("menuitem", { name: "Mark tabled" }),
    );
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
        from_minutes: {
          meeting_id: "m0",
          start_time: "2026-11-29T12:00:00.000Z",
        },
        source_meeting_id: "m0",
        reason: null,
      },
    ];
    const user = userEvent.setup();
    render(<EventAgenda page={page(true)} />);
    const suggested = screen.getByRole("region", { name: "Suggested" });
    expect(
      within(suggested).getByText(/From the minutes of .*November 29/),
    ).toBeTruthy();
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

  it("offers no Suggested to the event's maker without events:update (2026-12-16)", () => {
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
    render(<EventAgenda page={page(true, AGENDA_BEFORE, false)} />);
    expect(screen.queryByText("Suggested")).toBeNull();
    // They still shape the agenda, as the page's Edit lets them.
    expect(
      screen.getByRole("button", { name: "Reorder Spring housing forms" }),
    ).toBeTruthy();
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
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Someone else changed this agenda at the same time. Check it and try your change again.",
      }),
    );
    act(() => state.onFailed?.({ code: "event.agenda_locked" }));
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: "The meeting has started, so its agenda can only be checked off now.",
      }),
    );
  });
});
