import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  FRAPP_LINK_NOT_PUBLIC_MESSAGE,
  type EventAgendaItem,
  type EventAttachment,
} from "@repo/validation";

/**
 * An event's agenda and attachments on its sheet (#4934): read by everyone
 * who sees the event, edited in place by an `events:update` holder through
 * one coalescing editor (`useEventListsEditor`, which has its own spec).
 */

const state = vi.hoisted(() => ({
  resolved: new Map<string, unknown>(),
  candidates: [] as unknown[],
  toast: vi.fn(),
  toastFailure: vi.fn(),
  gateAllowed: true,
  change: vi.fn(),
  flush: vi.fn(async () => {}),
  suggestions: [] as unknown[],
  aiAvailable: false,
  writing: false,
  refresh: vi.fn(),
  add: vi.fn(async () => {}),
  dismiss: vi.fn(async () => {}),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useFrappLinks: () => ({ resolved: state.resolved, isLoading: false }),
  useFrappLinkCandidates: () => ({
    candidates: state.candidates,
    isLoading: false,
  }),
  useEventListsEditor: (
    _eventId: string,
    lists: { agenda: EventAgendaItem[]; attachments: EventAttachment[] },
  ) => ({
    ...lists,
    saving: false,
    change: state.change,
    flush: state.flush,
    settle: state.flush,
  }),
  useAgendaSuggestions: () => ({
    suggestions: state.suggestions,
    aiAvailable: state.aiAvailable,
    loading: false,
    writing: state.writing,
    refreshFailed: false,
    refresh: state.refresh,
  }),
  useAgendaSuggestionActions: () => ({
    add: state.add,
    dismiss: state.dismiss,
    adding: false,
  }),
}));

vi.mock("@/components/shared/subscription-gate", () => ({
  useSubscriptionGate: () => ({ allowed: state.gateAllowed }),
}));

vi.mock("@/lib/failure-toast", () => ({ toastFailure: state.toastFailure }));
vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: state.toast }),
}));

import {
  AgendaDraftList,
  EventAgendaSection,
  EventAttachmentsSection,
  EventMeetingLists,
} from "./event-agenda";

const agenda: EventAgendaItem[] = [
  { id: "a1", text: "Treasurer report", done: false },
  { id: "a2", text: "Rush recap", done: true },
];
const budgetLink: EventAttachment = {
  id: "x1",
  kind: "link",
  url: "https://docs.example.com/budget",
  title: "Budget",
};
const bylaws: EventAttachment = {
  id: "x2",
  kind: "document",
  document_id: "doc-1",
  title: "Bylaws",
};
const attachments: EventAttachment[] = [budgetLink, bylaws];

/** The entry at `index`, or a failure naming it. */
function at<T>(list: readonly T[], index: number): T {
  const entry = list[index];
  if (entry === undefined) throw new Error(`nothing at ${index}`);
  return entry;
}

/** Run each update the section hands up against `current`. */
function applied<T>(onChange: ReturnType<typeof vi.fn>, current: T[]): T[][] {
  return onChange.mock.calls.map(([update]) =>
    (update as (c: T[]) => T[])(current),
  );
}

beforeEach(() => {
  state.resolved = new Map();
  state.toast.mockReset();
  state.toastFailure.mockReset();
  state.change.mockReset();
  state.candidates = [];
  state.gateAllowed = true;
});

describe("EventAgendaSection", () => {
  it("shows a member the agenda in order, with no controls", () => {
    render(
      <EventAgendaSection agenda={agenda} canEdit={false} onChange={vi.fn()} />,
    );
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      ["1.Treasurer report", "2.Done: Rush recap"],
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("draws nothing for a member when the meeting has no agenda", () => {
    const { container } = render(
      <EventAgendaSection agenda={[]} canEdit={false} onChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("hands up a check-off, an add, a move and a remove as updates of the latest list", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<EventAgendaSection agenda={agenda} canEdit onChange={onChange} />);
    await user.click(
      screen.getByRole("checkbox", { name: "Treasurer report" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Add an agenda item" }),
      "  New   business {Enter}",
    );
    // The grip moves its row: dragged, or its arrow keys.
    screen.getByRole("button", { name: "Reorder Rush recap" }).focus();
    await user.keyboard("{ArrowUp}");
    // Remove is in the row's menu, red and last.
    await user.click(
      screen.getByRole("button", { name: 'More for "Treasurer report"' }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
    const runs = applied(onChange, agenda);
    expect(at(at(runs, 0), 0).done).toBe(true);
    expect(at(runs, 1)).toHaveLength(3);
    expect(at(at(runs, 1), 2)).toMatchObject({
      text: "New business",
      done: false,
    });
    expect(at(at(runs, 1), 2).id).toEqual(expect.any(String));
    expect(at(runs, 2).map((item) => item.id)).toEqual(["a2", "a1"]);
    expect(at(runs, 3)).toEqual([at(agenda, 1)]);
  });

  it("keeps focus on the moved row's grip, and says where it went", async () => {
    const user = userEvent.setup();
    function Held() {
      const [items, setItems] = useState(agenda);
      return (
        <EventAgendaSection
          agenda={items}
          canEdit
          onChange={(update) => setItems(update)}
        />
      );
    }
    render(<Held />);
    screen.getByRole("button", { name: "Reorder Treasurer report" }).focus();
    await user.keyboard("{ArrowDown}");
    const grip = screen.getByRole("button", {
      name: "Reorder Treasurer report",
    });
    expect(grip).toHaveFocus();
    expect(screen.getByText("Treasurer report, 2 of 2")).toBeInTheDocument();
    // A second press still reaches it: nothing further down to go.
    await user.keyboard("{ArrowUp}");
    expect(
      screen.getByRole("button", { name: "Reorder Treasurer report" }),
    ).toHaveFocus();
  });

  it("drops a pending refocus when the section closes", async () => {
    const first = render(
      <EventAgendaSection agenda={agenda} canEdit onChange={vi.fn()} />,
    );
    // Synchronous, so the move's frame is still waiting at the unmount.
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Reorder Treasurer report" }),
      { key: "ArrowDown" },
    );
    first.unmount();
    // The same agenda drawn again, before the closed one's frame has run.
    render(<EventAgendaSection agenda={agenda} canEdit onChange={vi.fn()} />);
    const other = screen.getByRole("button", { name: "Reorder Rush recap" });
    other.focus();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(other).toHaveFocus();
  });

  it("moves a row dragged by its grip past its neighbour's middle", () => {
    // Each row 40px tall, stacked from the top: the second's middle is 60.
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const index = this.parentElement
          ? Array.from(this.parentElement.children).indexOf(this)
          : 0;
        const top = index * 40;
        return {
          top,
          bottom: top + 40,
          height: 40,
          left: 0,
          right: 300,
          width: 300,
          x: 0,
          y: top,
          toJSON: () => ({}),
        } as DOMRect;
      });
    const onChange = vi.fn();
    render(<EventAgendaSection agenda={agenda} canEdit onChange={onChange} />);
    const grip = screen.getByRole("button", {
      name: "Reorder Treasurer report",
    });
    fireEvent.pointerDown(grip, { pointerId: 1, button: 0, clientY: 20 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 70 });
    fireEvent.pointerUp(grip, { pointerId: 1, clientY: 70 });
    rect.mockRestore();
    const runs = applied(onChange, agenda);
    expect(at(runs, 0).map((item) => item.id)).toEqual(["a2", "a1"]);
  });

  it("applies a move to the list as it stands when the update runs", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<EventAgendaSection agenda={agenda} canEdit onChange={onChange} />);
    screen.getByRole("button", { name: "Reorder Rush recap" }).focus();
    await user.keyboard("{ArrowUp}");
    // A newer item landed first in the meantime.
    const newer = [{ id: "n", text: "New", done: false }, ...agenda];
    expect(at(applied(onChange, newer), 0).map((item) => item.id)).toEqual([
      "n",
      "a2",
      "a1",
    ]);
  });
});

describe("checking items off (Paul 2026-11-19)", () => {
  it("holds the checkboxes until the meeting starts, and says so once", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EventAgendaSection
        agenda={agenda}
        canEdit
        checkOffOpen={false}
        onChange={onChange}
      />,
    );
    const box = screen.getByRole("checkbox", { name: "Treasurer report" });
    expect(box).toBeDisabled();
    expect(
      screen.getAllByText("Items can be checked off once the meeting starts."),
    ).toHaveLength(1);
    await user.click(box);
    expect(onChange).not.toHaveBeenCalled();
    // The list itself can still be written before the start.
    expect(
      screen.getByRole("textbox", { name: "Add an agenda item" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Reorder Rush recap" }),
    ).toBeEnabled();
  });

  it("counts what is done once it has started", () => {
    render(
      <EventAgendaSection
        agenda={agenda}
        canEdit
        checkOffOpen
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
  });

  it("draws the event form's list with no checkboxes", () => {
    render(
      <AgendaDraftList
        agenda={agenda}
        onChange={vi.fn()}
        draft=""
        onDraftChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(
      screen.getByRole("textbox", { name: "Add an agenda item" }),
    ).toBeInTheDocument();
  });
});

describe("EventAttachmentsSection", () => {
  it("opens a web link in a new tab and a record in the app, with no edit controls for a member", () => {
    state.resolved = new Map([
      [
        "document:doc-1",
        {
          key: "document:doc-1",
          state: "ok",
          title: "Bylaws (2026)",
          date: null,
          author: null,
        },
      ],
    ]);
    render(
      <EventAttachmentsSection
        attachments={attachments}
        canEdit={false}
        documentsOn
        onChange={vi.fn()}
      />,
    );
    const link = screen.getByRole("link", { name: /Budget/ });
    expect(link).toHaveAttribute("href", "https://docs.example.com/budget");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // The document's live name, not the one it was attached with.
    expect(
      screen.getByRole("link", { name: /Bylaws \(2026\)/ }),
    ).toHaveAttribute("href", "/documents?document=doc-1");
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("names a record the member can't open, or one that's gone, without opening it", () => {
    state.resolved = new Map([
      [
        "document:doc-1",
        {
          key: "document:doc-1",
          state: "hidden",
          title: null,
          date: null,
          author: null,
        },
      ],
      [
        "minutes:m-1",
        {
          key: "minutes:m-1",
          state: "removed",
          title: null,
          date: null,
          author: null,
        },
      ],
    ]);
    render(
      <EventAttachmentsSection
        attachments={[
          bylaws,
          { id: "x3", kind: "minutes", meeting_id: "m-1", title: "Minutes" },
        ]}
        canEdit={false}
        documentsOn
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("You don't have access")).toBeInTheDocument();
    expect(screen.getByText("Removed")).toBeInTheDocument();
    // The name it was attached with never shows to someone who can't open it.
    expect(screen.queryByText("Bylaws")).toBeNull();
  });

  it("draws nothing for a member when the meeting has none", () => {
    const { container } = render(
      <EventAttachmentsSection
        attachments={[]}
        canEdit={false}
        documentsOn
        onChange={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("refuses a bad link with its reason, and titles an untitled one by its domain", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EventAttachmentsSection
        attachments={[]}
        canEdit
        documentsOn={false}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Attach" }));
    const field = screen.getByRole("textbox", { name: "Attach" });
    await user.click(field);
    await user.paste(`https://a.example/${"x".repeat(2100)}`);
    await user.click(screen.getByRole("button", { name: "Add link" }));
    expect(screen.getByText(/too long/)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, "https://www.docs.example.com/agenda");
    await user.click(screen.getByRole("button", { name: "Add link" }));
    expect(at(applied(onChange, [] as EventAttachment[]), 0)).toEqual([
      expect.objectContaining({
        kind: "link",
        url: "https://www.docs.example.com/agenda",
        title: "docs.example.com",
      }),
    ]);
  });

  it.each(["https://test", "http://localhost:3000", "https://192.168.1.20"])(
    "refuses a link to %s, which no phone can open, saying why (#5883)",
    async (url) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <EventAttachmentsSection
          attachments={[]}
          canEdit
          documentsOn={false}
          onChange={onChange}
        />,
      );
      await user.click(screen.getByRole("button", { name: "Attach" }));
      await user.type(screen.getByRole("textbox", { name: "Attach" }), url);
      await user.click(screen.getByRole("button", { name: "Add link" }));
      expect(
        screen.getByText(FRAPP_LINK_NOT_PUBLIC_MESSAGE),
      ).toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("draws a stored link no phone can open as text, still removable (#5883)", () => {
    render(
      <EventAttachmentsSection
        attachments={[
          { id: "x9", kind: "link", url: "https://test", title: "Old notes" },
        ]}
        canEdit
        documentsOn
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Old notes")).toBeInTheDocument();
    expect(screen.getByText("test · not a working link")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: 'Remove "Old notes"' }),
    ).toBeInTheDocument();
  });

  it("attaches the record a pasted Frapp address names", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EventAttachmentsSection
        attachments={[]}
        canEdit
        documentsOn
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Attach" }));
    await user.click(screen.getByRole("textbox", { name: "Attach" }));
    await user.paste("https://app.frapp.live/meetings/m-9");
    // A record needs no title field.
    expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Attach" }));
    expect(at(applied(onChange, [] as EventAttachment[]), 0)).toEqual([
      expect.objectContaining({ kind: "minutes", meeting_id: "m-9" }),
    ]);
  });

  it("attaches a file it doesn't hold yet, storing no name with it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const long = "Spring budget ".repeat(20);
    state.candidates = [
      {
        target: { kind: "document", document_id: "doc-1" },
        name: "Bylaws",
        kind: "document",
        date: null,
      },
      {
        target: { kind: "document", document_id: "doc-2" },
        name: long,
        kind: "document",
        date: null,
      },
    ];
    render(
      <EventAttachmentsSection
        attachments={[bylaws]}
        canEdit
        documentsOn
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Attach" }));
    // Bylaws is attached already, so it isn't offered again.
    expect(screen.queryByRole("button", { name: /^Bylaws/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Spring budget/ }));
    const next = at(applied(onChange, [bylaws]), 0);
    expect(at(next, 1)).toMatchObject({
      kind: "document",
      document_id: "doc-2",
    });
    // A name stored with it would reach members who can't open the file.
    expect(at(next, 1)).not.toHaveProperty("title");
  });

  it("offers no Attach once the event holds ten", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({
      id: `l${i}`,
      kind: "link" as const,
      url: `https://a.example.com/${i}`,
      title: `L${i}`,
    }));
    render(
      <EventAttachmentsSection
        attachments={ten}
        canEdit
        documentsOn
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Attach" })).toBeNull();
    expect(screen.getByText("Holds 10 attachments.")).toBeInTheDocument();
  });
});

describe("EventMeetingLists", () => {
  it("offers the controls only when the chapter's writes are allowed", () => {
    state.gateAllowed = false;
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda, attachments }}
        canEdit
        upcoming={false}
        checkOffOpen
        documentsOn
      />,
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    // The lists still read.
    expect(screen.getByText("Treasurer report")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Budget/ })).toBeInTheDocument();
  });

  it("routes both sections through the one editor", async () => {
    const user = userEvent.setup();
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda, attachments }}
        canEdit
        upcoming={false}
        checkOffOpen
        documentsOn
      />,
    );
    await user.click(screen.getByRole("checkbox", { name: "Rush recap" }));
    await user.click(screen.getByRole("button", { name: 'Remove "Budget"' }));
    expect(state.change.mock.calls.map(([field]) => field)).toEqual([
      "agenda",
      "attachments",
    ]);
  });
});

describe("A started meeting's agenda (Paul 2026-11-20)", () => {
  it("is checked off, and offers no add, move or remove", () => {
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda, attachments }}
        canEdit
        upcoming
        checkOffOpen
        documentsOn
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Rush recap" })).toBeEnabled();
    // Its menu only tables now (#6478).
    expect(
      screen.getByRole("button", { name: 'More for "Rush recap"' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reorder/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Move/ })).toBeNull();
    expect(screen.queryByLabelText("Add an agenda item")).toBeNull();
    // Attachments still take a link in the room.
    expect(
      screen.getByRole("button", { name: 'Remove "Budget"' }),
    ).toBeEnabled();
  });

  it("before the start, is edited and not checked off", () => {
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda, attachments }}
        canEdit
        upcoming
        checkOffOpen={false}
        documentsOn
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Rush recap" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: 'More for "Rush recap"' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Add an agenda item")).toBeInTheDocument();
  });
});

describe("The agenda's outline (#6478)", () => {
  const outline: EventAgendaItem[] = [
    { id: "a1", text: "Budget", done: false },
    { id: "a2", text: "Line items", done: false, indented: true },
    { id: "a3", text: "Rush recap", done: false },
    { id: "n1", text: "Formal venue", done: false, section: "new_business" },
  ];

  it("reads to a member as an outline, New business last", () => {
    render(
      <EventAgendaSection
        agenda={outline}
        canEdit={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      ["1.Budget", "a.Line items", "2.Rush recap", "3.Formal venue"],
    );
    expect(
      screen.getByRole("group", { name: "New business" }),
    ).toBeInTheDocument();
  });

  it("indents and outdents from the row menu and with Ctrl+] and Ctrl+[ on the grip", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<EventAgendaSection agenda={outline} canEdit onChange={onChange} />);
    await user.click(
      screen.getByRole("button", { name: 'More for "Rush recap"' }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Indent" }));
    // The indented row's grip takes focus back a frame later.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    screen.getByRole("button", { name: "Reorder Line items" }).focus();
    await user.keyboard("{Control>}[[{/Control}");
    const runs = applied(onChange, outline);
    expect(at(runs, 0).find((item) => item.id === "a3")?.indented).toBe(true);
    expect(at(runs, 1).find((item) => item.id === "a2")?.indented).toBe(
      undefined,
    );
  });

  it("leaves Tab to move focus, and steps a parent past a whole group", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<EventAgendaSection agenda={outline} canEdit onChange={onChange} />);
    const grip = screen.getByRole("button", { name: "Reorder Rush recap" });
    grip.focus();
    await user.tab();
    expect(grip).not.toHaveFocus();
    screen.getByRole("button", { name: "Reorder Budget" }).focus();
    await user.keyboard("{ArrowDown}");
    expect(
      at(applied(onChange, outline), 0).map((item) =>
        item.indented ? `-${item.id}` : item.id,
      ),
    ).toEqual(["a3", "a1", "-a2", "n1"]);
  });

  it("once started, tables an item from its menu and shows the badge", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <EventAgendaSection
        agenda={outline}
        canEdit
        checkOffOpen
        itemsLocked
        onChange={onChange}
      />,
    );
    // The agenda's own rows only table; nothing else is offered.
    await user.click(screen.getByRole("button", { name: 'More for "Budget"' }));
    expect(
      (await screen.findAllByRole("menuitem")).map((item) => item.textContent),
    ).toEqual(["Mark tabled"]);
    await user.click(screen.getByRole("menuitem", { name: "Mark tabled" }));
    const marked = at(applied(onChange, outline), 0);
    expect(marked[0]).toMatchObject({ id: "a1", tabled: true, done: false });
    rerender(
      <EventAgendaSection
        agenda={marked}
        canEdit
        checkOffOpen
        itemsLocked
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole("checkbox", { name: "Budget" })).toBeNull();
    expect(screen.getByText("Tabled")).toBeInTheDocument();
    expect(screen.getByText("0 of 3 done · 1 tabled")).toBeInTheDocument();
  });

  it("sets a mark or a check rather than flipping it, so a replay never undoes the same one (#6483)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EventAgendaSection
        agenda={outline}
        canEdit
        checkOffOpen
        itemsLocked
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: 'More for "Budget"' }));
    await user.click(screen.getByRole("menuitem", { name: "Mark tabled" }));
    await user.click(screen.getByRole("checkbox", { name: "Rush recap" }));
    // Replayed on an agenda where another officer did the same meanwhile.
    const theirs = outline.map((entry) =>
      entry.id === "a1"
        ? { ...entry, tabled: true, done: false }
        : { ...entry, done: true },
    );
    const [tabled = [], checked = []] = applied(onChange, theirs);
    expect(at([tabled], 0).find((entry) => entry.id === "a1")).toMatchObject({
      tabled: true,
    });
    expect(at([checked], 0).find((entry) => entry.id === "a3")).toMatchObject({
      done: true,
    });
  });

  it("keeps New business open once started, and the agenda's own part shut", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EventAgendaSection
        agenda={outline}
        canEdit
        checkOffOpen
        itemsLocked
        newBusiness
        onChange={onChange}
      />,
    );
    expect(screen.queryByLabelText("Add an agenda item")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reorder Budget" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Reorder Formal venue" }),
    ).toBeInTheDocument();
    await user.type(
      screen.getByRole("textbox", { name: "Add a New business item" }),
      "Venue deposit{Enter}",
    );
    const added = at(applied(onChange, outline), 0);
    expect(added.at(-1)).toMatchObject({
      text: "Venue deposit",
      section: "new_business",
    });
  });

  it("offers an editor an empty New business that says what goes there", () => {
    render(
      <EventAgendaSection agenda={[]} canEdit newBusiness onChange={vi.fn()} />,
    );
    expect(
      screen.getByText("Items raised at the meeting go here"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Add a New business item" }),
    ).toBeInTheDocument();
  });
});

describe("Suggested agenda items (#5534)", () => {
  const tabled = {
    id: "s1",
    kind: "tabled",
    text: "Formal budget",
    tabled_from: {
      meeting_id: "m-first",
      start_time: "2026-11-11T23:00:00.000Z",
      times: 2,
    },
    source_meeting_id: "m-last",
    reason: null,
  };
  const suggested = {
    id: "s2",
    kind: "ai",
    text: "Venue check-in",
    tabled_from: null,
    source_meeting_id: "m-last",
    reason: "Still open from last week",
  };

  beforeEach(() => {
    state.suggestions = [tabled, suggested];
    state.aiAvailable = true;
    state.writing = false;
  });

  it("lists tabled matters with where they came from, then the model's, for an upcoming meeting", () => {
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda: [], attachments: [] }}
        canEdit
        upcoming
        checkOffOpen={false}
        documentsOn
      />,
    );
    const section = screen.getByRole("region", { name: "Suggested" });
    expect(section).toHaveTextContent("Formal budget");
    expect(
      screen.getByRole("link", { name: /Tabled from .* · 2nd time/ }),
    ).toHaveAttribute("href", "/meetings/m-first");
    expect(section).toHaveTextContent("Still open from last week");
  });

  it("labels an action item sent from minutes with those minutes, linking to them (#5790)", () => {
    state.suggestions = [
      {
        id: "s3",
        kind: "minutes",
        text: "Plan backup activities for rush",
        tabled_from: null,
        from_minutes: {
          meeting_id: "m-last",
          start_time: "2026-11-18T23:00:00.000Z",
        },
        source_meeting_id: "m-last",
        reason: null,
      },
    ];
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda: [], attachments: [] }}
        canEdit
        upcoming
        checkOffOpen={false}
        documentsOn
      />,
    );
    const section = screen.getByRole("region", { name: "Suggested" });
    expect(section).toHaveTextContent("Plan backup activities for rush");
    expect(
      screen.getByRole("link", { name: /^From the minutes of / }),
    ).toHaveAttribute("href", "/meetings/m-last");
  });

  it("adds and dismisses", async () => {
    const user = userEvent.setup();
    render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda: [], attachments: [] }}
        canEdit
        upcoming
        checkOffOpen={false}
        documentsOn
      />,
    );
    await user.click(
      screen.getByRole("button", { name: 'Add "Formal budget" to the agenda' }),
    );
    expect(state.add).toHaveBeenCalledWith("s1");
    await user.click(
      screen.getByRole("button", { name: 'Dismiss "Venue check-in"' }),
    );
    expect(state.dismiss).toHaveBeenCalledWith("s2");
  });

  it("shows nothing once the meeting has started, or to a member who can't edit", () => {
    const { rerender } = render(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda: [], attachments: [] }}
        canEdit
        upcoming
        checkOffOpen
        documentsOn
      />,
    );
    expect(screen.queryByRole("region", { name: "Suggested" })).toBeNull();
    rerender(
      <EventMeetingLists
        eventId="e1"
        lists={{ agenda: [], attachments: [] }}
        canEdit={false}
        upcoming
        checkOffOpen
        documentsOn
      />,
    );
    expect(screen.queryByRole("region", { name: "Suggested" })).toBeNull();
  });

  it("shows an added tabled item's chip on the agenda, to everyone", () => {
    render(
      <EventAgendaSection
        agenda={[
          {
            id: "a1",
            text: "Formal budget",
            done: false,
            tabled_from: tabled.tabled_from,
          },
        ]}
        canEdit={false}
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("link", { name: /Tabled from .* · 2nd time/ }),
    ).toHaveAttribute("href", "/meetings/m-first");
  });
});
