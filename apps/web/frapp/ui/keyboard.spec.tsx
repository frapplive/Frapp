import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONTROL_WORDS,
  TOAST_RETRY_WORD,
  STATUS_SYMBOLS,
  STATUS_WORDS,
} from "@repo/validation";
import { Gallery } from "../gallery/gallery";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { SearchField } from "./field";
import { ContextMenu, MoreMenu, type MenuEntry } from "./menu";
import { FilterButton, NewButton, PaneHeader } from "./pane-header";
import { Picker } from "./picker";
import { Popover } from "./popover";
import { Group, Row } from "./row";
import { Choice, Tabs, ViewSwitch } from "./segments";
import { ErrorCard } from "./states";
import { StatusSymbol } from "./status-symbol";
import { S } from "./symbol";
import {
  dismissToast,
  forgetLastUndo,
  runLastUndo,
  toast,
  toastStore,
  UNDO_KEY_MS,
  useOwnUndoKey,
} from "./toast";
import { useUnsavedGuard } from "./unsaved-guard";
import { Window } from "./window";

const ui = vi.hoisted(() => ({ sent: vi.fn(), path: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => ui.path,
}));
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: ui.sent,
}));

/**
 * #6445's keyboard box: every control is reachable and visibly focused, and
 * menus and dialogs trap focus and give it back. Plus the behaviour the
 * contract promises that a picture can't show.
 */
afterEach(() => {
  act(() => dismissToast());
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * jsdom lays nothing out, so a pane header never learns its width. This
 * gives every observed element the width asked for: under the fold, the
 * header draws its narrow form (the pane beside chat).
 */
function panesAre(width: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly report: (entries: unknown[]) => void) {}
      observe() {
        this.report([{ contentRect: { width } }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );
}

const FOCUSABLE =
  'button, a[href], input, textarea, [tabindex]:not([tabindex="-1"])';

/** The classes that draw a focus mark: the white ring, or a field's line in the chapter's colour. */
const FOCUS_MARK =
  /fr:(after:)?focus(-visible)?:(after:)?(outline-focus|border-accent-primary)/;
/**
 * A search field draws its mark on the pill around its input; the bullet
 * box on the box around its lines, two levels up.
 */
const FOCUS_WITHIN_MARK = /fr:focus-within:border-accent-primary/;

function marksFocus(node: HTMLElement): boolean {
  if (FOCUS_MARK.test(node.getAttribute("class") ?? "")) return true;
  for (let up = node.parentElement; up; up = up.parentElement) {
    if (FOCUS_WITHIN_MARK.test(up.getAttribute("class") ?? "")) return true;
  }
  return false;
}

describe("every control is reachable and visibly focused", () => {
  it("every focusable element in the gallery draws a focus mark", () => {
    render(<Gallery />);
    const controls = [
      ...document.body.querySelectorAll<HTMLElement>(FOCUSABLE),
    ];
    expect(controls.length).toBeGreaterThan(80);
    const unmarked = controls
      .filter((node) => !node.hasAttribute("disabled"))
      // A roving group gives one tab stop; its other members are reached by arrows.
      .filter((node) => node.getAttribute("tabindex") !== "-1")
      // Radix's tab list takes focus only to hand it to its current tab.
      .filter((node) => node.getAttribute("role") !== "tablist")
      .filter((node) => !marksFocus(node))
      .map(
        (node) =>
          `${node.tagName.toLowerCase()} "${node.getAttribute("aria-label") ?? node.textContent}"`,
      );
    expect(unmarked).toEqual([]);
  });

  it("the same holds beside chat, where the header has folded", async () => {
    panesAre(576);
    const user = userEvent.setup();
    render(<Gallery />);
    await user.click(screen.getByRole("tab", { name: "Beside chat" }));
    const controls = [
      ...document.body.querySelectorAll<HTMLElement>(FOCUSABLE),
    ];
    expect(controls.length).toBeGreaterThan(80);
    const unmarked = controls
      .filter((node) => !node.hasAttribute("disabled"))
      .filter((node) => node.getAttribute("tabindex") !== "-1")
      .filter((node) => node.getAttribute("role") !== "tablist")
      .filter((node) => !marksFocus(node))
      .map(
        (node) =>
          `${node.tagName.toLowerCase()} "${node.getAttribute("aria-label") ?? node.textContent}"`,
      );
    expect(unmarked).toEqual([]);
  });

  it("nothing in the gallery is taken out of the tab order but a roving group's members and a crumb's twin", () => {
    render(<Gallery />);
    const skipped = [
      ...document.body.querySelectorAll<HTMLElement>('[tabindex="-1"]'),
    ].filter(
      (node) =>
        !["tab", "radio", "tabpanel"].includes(
          node.getAttribute("role") ?? "",
        ) && node.getAttribute("aria-hidden") !== "true",
    );
    expect(skipped).toEqual([]);
  });

  it("a greyed main action stays reachable, says why, and does nothing when pressed", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="main" unmet="Add a title first" onClick={onClick}>
        Create event
      </Button>,
    );
    await user.tab();
    const button = screen.getByRole("button", { name: "Create event" });
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Add a title first",
    );
    await user.keyboard("{Enter}");
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("a pending button takes no second press", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button pending onClick={onClick}>
        Save
      </Button>,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("a row is one control, and its trailing button is its own", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onMore = vi.fn();
    render(
      <Row
        title="Spring budget"
        meta="November 14"
        onOpen={onOpen}
        trailing={<button onClick={onMore}>Pin</button>}
      />,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Spring budget" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("a view switch is one tab stop, and the arrows move and pick", async () => {
    const user = userEvent.setup();
    function Views() {
      const [view, setView] = useState<"schedule" | "month" | "tasks">("month");
      return (
        <ViewSwitch
          label="Calendar views"
          value={view}
          onChange={setView}
          views={[
            { value: "schedule", label: "Schedule" },
            { value: "month", label: "Month" },
            { value: "tasks", label: "Tasks" },
          ]}
        />
      );
    }
    render(<Views />);
    await user.tab();
    expect(screen.getByRole("tab", { name: "Month" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Tasks" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Tasks" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Schedule" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Tasks" })).toHaveFocus();
  });

  it("a page with one view draws no switch", () => {
    const { container } = render(
      <ViewSwitch
        label="Views"
        value="mine"
        onChange={() => {}}
        views={[{ value: "mine", label: "Mine" }]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("a choice with nothing answered holds nothing, and is still reachable", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Choice
        label="Attendance"
        value={null}
        onChange={onChange}
        options={[
          { value: "here", label: "Here", tone: "ok" },
          { value: "late", label: "Late", tone: "warn" },
        ]}
      />,
    );
    expect(screen.queryAllByRole("radio", { checked: true })).toHaveLength(0);
    await user.tab();
    expect(screen.getByRole("radio", { name: "Here" })).toHaveFocus();
    await user.keyboard(" ");
    expect(onChange).toHaveBeenCalledWith("here");
  });

  it("with nothing answered, an arrow starts from the nearer end", async () => {
    const user = userEvent.setup();
    const options = [
      { value: "none", label: "None" },
      { value: "photo", label: "Photo" },
      { value: "link", label: "Link" },
    ] as const;
    const onChange = vi.fn();
    render(
      <Choice
        label="Proof"
        value={null}
        onChange={onChange}
        options={options}
      />,
    );
    await user.tab();
    await user.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenLastCalledWith("link");
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("none");
  });

  it("with two answers and nothing held, the two arrows still differ", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Choice
        label="Major"
        value={null}
        onChange={onChange}
        options={[
          { value: "cs", label: "Computer Science" },
          { value: "econ", label: "Economics" },
        ]}
      />,
    );
    await user.tab();
    await user.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenLastCalledWith("econ");
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("cs");
  });

  it("a row with an address is a link", () => {
    render(
      <Group>
        <Row title="Spring budget" href="/documents?doc=budget" />
      </Group>,
    );
    expect(screen.getByRole("link", { name: "Spring budget" })).toHaveAttribute(
      "href",
      "/documents?doc=budget",
    );
  });
});

describe("the pane header beside chat", () => {
  function Page({ onQuery }: { onQuery?: (query: string) => void }) {
    const [query, setQuery] = useState("");
    const [view, setView] = useState<"schedule" | "month" | "tasks">("month");
    return (
      <PaneHeader
        title="Calendar"
        views={
          <ViewSwitch
            label="Calendar views"
            value={view}
            onChange={setView}
            views={[
              { value: "schedule", label: "Schedule" },
              { value: "month", label: "Month" },
              { value: "tasks", label: "Tasks" },
            ]}
          />
        }
        search={{
          value: query,
          onChange: (next) => {
            setQuery(next);
            onQuery?.(next);
          },
          placeholder: "Search events",
        }}
        filter={<FilterButton count={2}>Filters</FilterButton>}
        action={<NewButton thing="event" />}
        more={ENTRIES}
        onClose={() => {}}
      />
    );
  }

  it("at the window's width it draws every control in the boards' order", () => {
    panesAre(1100);
    render(<Page />);
    const header = screen.getByRole("banner");
    const order = [
      within(header).getByRole("heading", { name: "Calendar" }),
      within(header).getByRole("tablist", { name: "Calendar views" }),
      within(header).getByRole("searchbox", { name: "Search" }),
      within(header).getByRole("button", { name: "Filter, 2 on" }),
      // The main action, then "..." and the X at the edge (R2Month, R3Task).
      within(header).getByRole("button", { name: "New event" }),
      within(header).getByRole("button", { name: "More for Calendar" }),
      within(header).getByRole("button", { name: "Close Calendar" }),
    ];
    order.slice(1).forEach((node, index) => {
      expect(
        order[index]!.compareDocumentPosition(node) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
    expect(
      within(header).getByRole("button", { name: "Filter, 2 on" }),
    ).toHaveTextContent("Filter2");
  });

  it("folds search and Filter to their symbols and three views to one picker, and keeps the title", () => {
    panesAre(576);
    render(<Page />);
    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("heading", { name: "Calendar" }),
    ).toBeInTheDocument();
    expect(within(header).queryByRole("searchbox")).not.toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Search" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Filter, 2 on" }),
    ).toHaveTextContent("");
    expect(within(header).queryByRole("tablist")).not.toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: /Calendar views.*Month/ }),
    ).toBeInTheDocument();
    // Nothing leaves the header.
    expect(
      within(header).getByRole("button", { name: "New event" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "More for Calendar" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Close Calendar" }),
    ).toBeInTheDocument();
  });

  it("a folded search never hides a query: it stays open while it holds one, and closing clears it", async () => {
    panesAre(576);
    const user = userEvent.setup();
    const onQuery = vi.fn();
    render(<Page onQuery={onQuery} />);
    const header = screen.getByRole("banner");
    await user.click(within(header).getByRole("button", { name: "Search" }));
    const field = within(header).getByRole("searchbox");
    expect(field).toHaveFocus();
    await user.keyboard("ban");
    expect(onQuery).toHaveBeenLastCalledWith("ban");
    // Focus leaves; the field stays, because the page is still filtered.
    await user.tab();
    expect(within(header).getByRole("searchbox")).toHaveValue("ban");
    // Its X clears the query as it closes, and focus goes back to the symbol.
    await user.click(within(header).getByRole("button", { name: "Close" }));
    expect(onQuery).toHaveBeenLastCalledWith("");
    expect(within(header).queryByRole("searchbox")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(header).getByRole("button", { name: "Search" }),
      ).toHaveFocus(),
    );
  });

  it("Escape clears the folded search, and Escape again closes it", async () => {
    panesAre(576);
    const user = userEvent.setup();
    render(<Page />);
    const header = screen.getByRole("banner");
    await user.click(within(header).getByRole("button", { name: "Search" }));
    await user.keyboard("ban{Escape}");
    expect(within(header).getByRole("searchbox")).toHaveValue("");
    await user.keyboard("{Escape}");
    expect(within(header).queryByRole("searchbox")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(header).getByRole("button", { name: "Search" }),
      ).toHaveFocus(),
    );
  });
});

const ENTRIES: MenuEntry[] = [
  { label: "Rename", icon: <S.edit />, onSelect: vi.fn() },
  "separator",
  { label: "Delete", icon: <S.delete />, danger: true, onSelect: vi.fn() },
];

describe("menus and dialogs trap focus and give it back", () => {
  it("a dialog holds focus inside, and Escape returns it to what opened it", async () => {
    const user = userEvent.setup();
    function Asks() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Delete this message?</Button>
          <button>Outside</button>
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title="Delete this message?"
            actions={
              <>
                <Button onClick={() => setOpen(false)}>Cancel</Button>
                <Button variant="danger">Delete</Button>
              </>
            }
          />
        </>
      );
    }
    render(<Asks />);
    const opener = screen.getByRole("button", { name: "Delete this message?" });
    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Delete this message?" });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    const confirm = within(dialog).getByRole("button", { name: "Delete" });
    // The way out takes the focus first, so Enter never destroys.
    expect(cancel).toHaveFocus();
    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("a menu opens from the keyboard, moves by arrows, and Escape returns focus", async () => {
    const user = userEvent.setup();
    render(<MoreMenu label="More for Spring budget" entries={ENTRIES} />);
    const more = screen.getByRole("button", { name: "More for Spring budget" });
    await user.tab();
    expect(more).toHaveFocus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Rename", "Delete"]);
    // Opened from the keyboard, the first row has the focus already.
    await waitFor(() =>
      expect(
        within(menu).getByRole("menuitem", { name: "Rename" }),
      ).toHaveFocus(),
    );
    await user.keyboard("{ArrowDown}");
    expect(
      within(menu).getByRole("menuitem", { name: "Delete" }),
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await waitFor(() => expect(more).toHaveFocus());
  });

  it("right click opens the same list the ... opens", async () => {
    const user = userEvent.setup();
    render(
      <ContextMenu entries={ENTRIES} label="More for Spring budget">
        <div>Spring budget</div>
      </ContextMenu>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("Spring budget"),
    });
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Rename", "Delete"]);
  });

  it("right click opens a row's second list, as the ... does", async () => {
    const user = userEvent.setup();
    const pin = vi.fn();
    const entries: MenuEntry[] = [
      { label: "Rename", icon: <S.edit />, onSelect: vi.fn() },
      {
        label: "More",
        icon: <S.edit />,
        onSelect: vi.fn(),
        submenu: [
          { label: "Pin to the channel", icon: <S.edit />, onSelect: pin },
        ],
      },
    ];
    render(
      <ContextMenu entries={entries} label="Message actions">
        <div>tailgate starts at 11</div>
      </ContextMenu>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("tailgate starts at 11"),
    });
    const more = await screen.findByRole("menuitem", { name: "More" });
    expect(more).toHaveAttribute("aria-haspopup", "menu");
    act(() => more.focus());
    await user.keyboard("{ArrowRight}");
    const row = await screen.findByRole("menuitem", {
      name: "Pin to the channel",
    });
    await waitFor(() => expect(row).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(pin).toHaveBeenCalledOnce();
  });

  it("a choice row says whether it is ticked, in both menus", async () => {
    const user = userEvent.setup();
    const entries: MenuEntry[] = [
      {
        label: "Unread only",
        icon: <S.edit />,
        checked: true,
        onSelect: vi.fn(),
      },
      {
        label: "Hide muted",
        icon: <S.edit />,
        checked: false,
        onSelect: vi.fn(),
      },
      { label: "Rename", icon: <S.edit />, onSelect: vi.fn() },
    ];
    const ticks = () => [
      screen.getByRole("menuitemcheckbox", { name: "Unread only" }),
      screen.getByRole("menuitemcheckbox", { name: "Hide muted" }),
    ];
    const { unmount } = render(<MoreMenu label="Channels" entries={entries} />);
    await user.click(screen.getByRole("button", { name: "Channels" }));
    await screen.findByRole("menu");
    expect(ticks().map((row) => row.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
    ]);
    // A plain action is no choice.
    expect(
      screen.getByRole("menuitem", { name: "Rename" }),
    ).not.toHaveAttribute("aria-checked");
    await user.keyboard("{Escape}");
    unmount();

    render(
      <ContextMenu entries={entries} label="Channels">
        <div>Chapter</div>
      </ContextMenu>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("Chapter"),
    });
    await screen.findByRole("menu");
    expect(ticks().map((row) => row.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
    ]);
  });

  it("Escape in a search field inside a popover clears the text first, and only then closes the popover", async () => {
    const user = userEvent.setup();
    function Filters() {
      const [query, setQuery] = useState("");
      return (
        <Popover label="Filters" trigger={<Button>Filter</Button>}>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search roles"
          />
        </Popover>
      );
    }
    render(<Filters />);
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const field = await screen.findByRole("searchbox");
    await user.click(field);
    await user.keyboard("de");
    expect(field).toHaveValue("de");
    await user.keyboard("{Escape}");
    // The layer is still there, with the field emptied.
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Filters" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("Tab and Shift+Tab go round a popover's controls and never leave it", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>Before</button>
        <Popover label="Filters" trigger={<Button>Filter</Button>}>
          <button>First</button>
          <button>Last</button>
        </Popover>
        <button>After</button>
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const panel = screen.getByRole("dialog", { name: "Filters" });
    const first = within(panel).getByRole("button", { name: "First" });
    const last = within(panel).getByRole("button", { name: "Last" });
    expect(first).toHaveFocus();
    await user.tab();
    expect(last).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    expect(panel).toBeInTheDocument();
  });

  it("from the panel itself, Tab and Shift+Tab land on its visible controls", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>Before</button>
        <Popover label="Filters" trigger={<Button>Filter</Button>}>
          <button>First</button>
          <button>Last</button>
          <button hidden>Shown on hover</button>
        </Popover>
        <button>After</button>
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const panel = screen.getByRole("dialog", { name: "Filters" });
    // A click on the panel's padding leaves the focus on the panel.
    act(() => panel.focus());
    await user.tab({ shift: true });
    expect(within(panel).getByRole("button", { name: "Last" })).toHaveFocus();
    act(() => panel.focus());
    await user.tab();
    expect(within(panel).getByRole("button", { name: "First" })).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Filters" })).toBe(panel);
  });

  it("Shift+Tab from a tab inside a popover goes round, not out", async () => {
    const user = userEvent.setup();
    function Gifs() {
      const [tab, setTab] = useState<"search" | "starred">("search");
      return (
        <Popover label="GIFs" trigger={<Button>GIF</Button>}>
          <Tabs
            label="GIFs"
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "search",
                label: "Search",
                content: <button>Result</button>,
              },
              {
                value: "starred",
                label: "Starred",
                content: <button>Kept</button>,
              },
            ]}
          />
        </Popover>
      );
    }
    render(
      <>
        <button>Before</button>
        <Gifs />
      </>,
    );
    await user.click(screen.getByRole("button", { name: "GIF" }));
    const panel = screen.getByRole("dialog", { name: "GIFs" });
    const search = within(panel).getByRole("tab", { name: "Search" });
    act(() => search.focus());
    await user.tab({ shift: true });
    expect(screen.getByRole("dialog", { name: "GIFs" })).toBe(panel);
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    expect(search).not.toHaveFocus();
  });

  it("a short picker keeps Tab on its list, and a pick gives focus back to the pill", async () => {
    const user = userEvent.setup();
    function Sort() {
      const [value, setValue] = useState<"new" | "old" | null>(null);
      return (
        <>
          <button>Before</button>
          <Picker
            label="Sorted by"
            placeholder="Sort"
            value={value}
            onChange={setValue}
            options={[
              { value: "new", label: "Newest" },
              { value: "old", label: "Oldest" },
            ]}
          />
          <button>After</button>
        </>
      );
    }
    render(<Sort />);
    const pill = screen.getByRole("button", { name: /Sorted by/ });
    await user.click(pill);
    const panel = screen.getByRole("dialog", { name: "Sorted by" });
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    await user.tab();
    expect(screen.getByRole("dialog", { name: "Sorted by" })).toBe(panel);
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    await user.tab({ shift: true });
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Sorted by" }),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(pill).toHaveFocus());
  });

  it("a long picker keeps Tab on its search line", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 12 }, (_, at) => ({
      value: `role-${at}`,
      label: `Role ${at + 1}`,
    }));
    render(
      <>
        <Picker
          label="Role"
          placeholder="Pick a role"
          value={null}
          onChange={vi.fn()}
          options={many}
        />
        <button>After</button>
      </>,
    );
    await user.click(screen.getByRole("button", { name: /Role/ }));
    const search = await screen.findByRole("combobox");
    await user.click(search);
    await user.tab();
    expect(search).toHaveFocus();
    await user.tab({ shift: true });
    expect(search).toHaveFocus();
  });

  it("Tab stays in the filters, and in a picker opened inside them", async () => {
    const user = userEvent.setup();
    function Filters() {
      const [from, setFrom] = useState<"anyone" | "me" | null>(null);
      return (
        <PaneHeader
          title="Messages"
          filter={
            <FilterButton>
              <Button size="small">Clear</Button>
              <Picker
                label="From"
                placeholder="From"
                value={from}
                onChange={setFrom}
                options={[
                  { value: "anyone", label: "Anyone" },
                  { value: "me", label: "Me" },
                ]}
              />
            </FilterButton>
          }
        />
      );
    }
    render(<Filters />);
    await user.click(screen.getByRole("button", { name: /Filter/ }));
    const filters = screen.getByRole("dialog", { name: "Filter" });
    const clear = within(filters).getByRole("button", { name: "Clear" });
    const from = within(filters).getByRole("button", { name: /From/ });
    expect(clear).toHaveFocus();
    await user.tab();
    expect(from).toHaveFocus();
    await user.tab();
    expect(clear).toHaveFocus();
    await user.tab({ shift: true });
    expect(from).toHaveFocus();
    await user.keyboard("{Enter}");
    const list = await screen.findByRole("dialog", { name: "From" });
    await user.tab();
    expect(list).toContainElement(document.activeElement as HTMLElement);
    expect(filters).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(from).toHaveFocus());
    expect(screen.getByRole("dialog", { name: "Filter" })).toBe(filters);
  });

  it("an empty menu draws no ...", () => {
    const { container } = render(<MoreMenu label="More" entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a dialog's title", () => {
  it("is set in the heading role, as on the phone (#6677)", async () => {
    render(<Dialog open onOpenChange={() => {}} title="Rename folder" />);
    const dialog = await screen.findByRole("dialog", { name: "Rename folder" });
    const title = within(dialog).getByText("Rename folder");
    expect(title.className.split(" ")).toContain("fr:text-heading");
  });
});

describe("floating layers mount inside the Window, where the chapter's colour is set", () => {
  it("a dialog and a toast are inside the element that carries the palette", async () => {
    function Page() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog open={open} onOpenChange={setOpen} title="Rename folder" />
      );
    }
    const accent = {
      "--accent-text": "var(--fr-color-ok)",
    } as React.CSSProperties;
    const { container } = render(
      <Window accent={accent}>
        <Page />
      </Window>,
    );
    const scope = container.firstElementChild as HTMLElement;
    expect(scope.style.getPropertyValue("--accent-text")).toBe(
      "var(--fr-color-ok)",
    );
    const dialog = await screen.findByRole("dialog", { name: "Rename folder" });
    expect(scope.contains(dialog)).toBe(true);
    act(() =>
      toast({ line: "Deleted", action: { label: "Undo", onAction: () => {} } }),
    );
    expect(scope.contains(await screen.findByText("Deleted"))).toBe(true);
  });

  it("the toaster is no box in the window's row", async () => {
    const { container } = render(<Window>{null}</Window>);
    const scope = container.firstElementChild as HTMLElement;
    const region = await screen.findByRole("region");
    // Radix's region wrapper is static; what holds it must be out of flow,
    // or the row's gap pushes the pane in from the right.
    expect(region.parentElement?.className).toContain("fr:fixed");
    const inFlow = [...scope.children].filter(
      (child) => !/fr:(absolute|fixed|contents)/.test(child.className),
    );
    expect(inFlow).toEqual([]);
  });

  it("a toast offers its one action, and a new toast replaces the one showing", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<Window>{null}</Window>);
    act(() => toast({ line: "Link copied" }));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    act(() => toast({ line: "Deleted", action: { label: "Undo", onAction } }));
    expect(await screen.findByText("Deleted")).toBeInTheDocument();
    expect(screen.queryByText("Link copied")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("a screen reader hears it in the phone's words, once (#6897)", async () => {
    render(<Window>{null}</Window>);
    act(() =>
      toast({ line: "Deleted", action: { label: "Undo", onAction: () => {} } }),
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        /^Notification Deleted\. Undo available\.$/,
      ),
    );
  });

  it("an error toast says what failed with the problem symbol, Try again and an X, and returns its id (#8544)", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<Window>{null}</Window>);
    const failed = {
      tone: "error" as const,
      line: "Couldn't save your edit",
      action: { label: TOAST_RETRY_WORD, onAction },
    };
    let id = 0;
    act(() => {
      id = toast(failed);
    });
    const line = await screen.findByText("Couldn't save your edit");
    expect(
      line.parentElement!.querySelector("svg.fr\\:text-bad"),
    ).not.toBeNull();
    expect(
      screen.getByRole("button", { name: CONTROL_WORDS.dismiss }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: TOAST_RETRY_WORD }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(screen.queryByText("Couldn't save your edit")).toBeNull();
    act(() => {
      id = toast(failed);
    });
    act(() => dismissToast(id));
    expect(screen.queryByText("Couldn't save your edit")).toBeNull();
  });

  it("records what an error toast was answered with, and lets the next toast leave", async () => {
    const user = userEvent.setup();
    ui.sent.mockClear();
    render(<Window>{null}</Window>);
    const failed = {
      tone: "error" as const,
      line: "Couldn't save your edit",
      action: { label: TOAST_RETRY_WORD, onAction: () => undefined },
    };
    for (const [name, press] of [
      [TOAST_RETRY_WORD, "action"],
      [CONTROL_WORDS.dismiss, "dismiss"],
    ] as const) {
      act(() => {
        toast(failed);
      });
      await user.click(await screen.findByRole("button", { name }));
      expect(ui.sent).toHaveBeenLastCalledWith("toast-pressed", {
        toast: failed.line,
        tone: "error",
        press,
      });
    }
    // Answered under the pointer, it doesn't hold the next one's clock.
    vi.useFakeTimers();
    try {
      act(() => {
        toast({ line: "Forwarded" });
      });
      act(() => vi.advanceTimersByTime(5100));
      expect(screen.queryByText("Forwarded")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("an error toast comes down on the second move to another page", () => {
    ui.path = "/calendar";
    const { rerender } = render(<Window>{null}</Window>);
    act(() => {
      toast({ tone: "error", line: "Couldn't save your edit" });
    });
    ui.path = "/tasks";
    rerender(<Window>{null}</Window>);
    expect(screen.getByText("Couldn't save your edit")).toBeInTheDocument();
    ui.path = "/chat";
    rerender(<Window>{null}</Window>);
    expect(screen.queryByText("Couldn't save your edit")).toBeNull();
  });

  it("a lasting toast stays until its Dismiss is pressed (#6897)", async () => {
    const user = userEvent.setup();
    render(<Window>{null}</Window>);
    act(() =>
      toast({ line: "Couldn't confirm the event was created", lasting: true }),
    );
    await user.click(
      await screen.findByRole("button", { name: CONTROL_WORDS.dismiss }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Couldn't confirm the event was created"),
      ).toBeNull(),
    );
  });
});

describe("Ctrl+Z runs the newest Undo (Paul, 2026-12-15)", () => {
  afterEach(() => {
    forgetLastUndo();
    act(() => dismissToast());
  });

  it("runs it once, from anywhere but a box, and takes its toast down", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(<Window>{null}</Window>);
    act(() =>
      toast({ line: "Marked done", action: { label: "Undo", onAction } }),
    );
    expect(await screen.findByText("Marked done")).toBeInTheDocument();
    await user.keyboard("{Control>}z{/Control}");
    expect(onAction).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText("Marked done")).toBeNull());
    await user.keyboard("{Meta>}z{/Meta}");
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("leaves Ctrl+Z to a box being typed in", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <Window>
        <input aria-label="Name" />
      </Window>,
    );
    act(() =>
      toast({ line: "Marked done", action: { label: "Undo", onAction } }),
    );
    await user.click(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Control>}z{/Control}");
    expect(onAction).not.toHaveBeenCalled();
  });

  it("doesn't run an Undo already pressed, a toast's other action, or one past its minute", async () => {
    const user = userEvent.setup();
    const undo = vi.fn();
    const open = vi.fn();
    render(<Window>{null}</Window>);
    act(() =>
      toast({ line: "Deleted", action: { label: "Undo", onAction: undo } }),
    );
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(runLastUndo()).toBe(false);
    act(() =>
      toast({ line: "Album made", action: { label: "Open", onAction: open } }),
    );
    expect(runLastUndo()).toBe(false);
    expect(open).not.toHaveBeenCalled();
    act(() =>
      toast({ line: "Deleted", action: { label: "Undo", onAction: undo } }),
    );
    expect(runLastUndo(Date.now() + UNDO_KEY_MS + 1)).toBe(false);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("forgets an Undo an error toast replaced", () => {
    const undo = vi.fn();
    render(<Window>{null}</Window>);
    act(() => {
      toast({ line: "Unpinned", action: { label: "Undo", onAction: undo } });
    });
    act(() => {
      toastStore.show({ tone: "error", line: "A photo didn't upload" });
    });
    expect(runLastUndo()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it("forgets an Undo once a newer toast says something else", () => {
    const undo = vi.fn();
    render(<Window>{null}</Window>);
    act(() =>
      toast({ line: "Marked done", action: { label: "Undo", onAction: undo } }),
    );
    act(() => toast({ line: "Marked not done" }));
    expect(runLastUndo()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });

  it("leaves Ctrl+Z to a screen that keeps it for its own undo", async () => {
    function OwnUndo() {
      useOwnUndoKey();
      return null;
    }
    const user = userEvent.setup();
    const undo = vi.fn();
    const { rerender } = render(
      <Window>
        <OwnUndo />
      </Window>,
    );
    act(() =>
      toast({ line: "Marked done", action: { label: "Undo", onAction: undo } }),
    );
    await user.keyboard("{Control>}z{/Control}");
    expect(undo).not.toHaveBeenCalled();
    rerender(<Window>{null}</Window>);
    await user.keyboard("{Control>}z{/Control}");
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("takes a keydown with no key (Chrome's autofill) in its stride", () => {
    const errors: unknown[] = [];
    const heard = (event: ErrorEvent) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener("error", heard);
    render(<Window>{null}</Window>);
    window.dispatchEvent(new Event("keydown"));
    window.removeEventListener("error", heard);
    expect(errors).toEqual([]);
  });

  it("knows Ctrl+Z by its place on a layout whose letter isn't Latin", () => {
    const undo = vi.fn();
    render(<Window>{null}</Window>);
    act(() =>
      toast({ line: "Marked done", action: { label: "Undo", onAction: undo } }),
    );
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "я", code: "KeyZ", ctrlKey: true }),
      );
    });
    expect(undo).toHaveBeenCalledTimes(1);
  });
});

describe("the unsaved-changes guard", () => {
  function Form({
    changed,
    onLeave,
  }: {
    changed: boolean;
    onLeave: () => void;
  }) {
    const guard = useUnsavedGuard({
      changed,
      line: "You changed your major and have not saved it.",
    });
    return (
      <>
        <Button onClick={() => guard.attempt(onLeave)}>Cancel</Button>
        {guard.dialog}
      </>
    );
  }

  it("leaves at once when nothing would be lost", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    render(<Form changed={false} onLeave={onLeave} />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks first when work would be lost, with the keeping answer under Enter", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    render(<Form changed onLeave={onLeave} />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = screen.getByRole("dialog", {
      name: "Discard your changes?",
    });
    expect(dialog).toHaveTextContent(
      "You changed your major and have not saved it.",
    );
    expect(onLeave).not.toHaveBeenCalled();
    expect(
      within(dialog).getByRole("button", { name: "Keep editing" }),
    ).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onLeave).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the error card reads the failure", () => {
  const refused = Object.assign(new Error("Forbidden"), { status: 403 });
  const noAnswer = Object.assign(new Error("Server error"), { status: 503 });

  it("offers no retry for a refusal, which would only be refused again", () => {
    render(
      <ErrorCard
        title="Recruitment didn't load"
        error={refused}
        onRetry={() => {}}
      />,
    );
    const card = screen.getByRole("alert");
    expect(card).toHaveTextContent("Recruitment didn't load");
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
    // The shared words for it, never the status or the server's message.
    expect(card).not.toHaveTextContent(/403|Forbidden|connection/i);
  });

  it("offers Try again where trying again can work", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorCard error={noAnswer} onRetry={onRetry} />);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/503|Server error/);
  });

  it("takes a screen's own line, and with no failure and no retry is only words", () => {
    render(
      <ErrorCard
        title="Google Drive stopped syncing"
        body="The link expired on Tuesday."
      />,
    );
    const card = screen.getByRole("alert");
    expect(card).toHaveTextContent("The link expired on Tuesday.");
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("words and names", () => {
  it("late and waiting are one glyph, told apart by the word", () => {
    render(
      <>
        {STATUS_SYMBOLS.map((status) => (
          <StatusSymbol key={status} status={status} />
        ))}
      </>,
    );
    const glyph = (word: string) =>
      screen
        .getByRole("button", { name: word })
        .querySelector("path")
        ?.getAttribute("d");
    expect(glyph(STATUS_WORDS.late)).toBe(glyph(STATUS_WORDS.waiting));
    const glyphs = new Set(
      STATUS_SYMBOLS.map((status) => glyph(STATUS_WORDS[status])),
    );
    expect(STATUS_SYMBOLS).toHaveLength(5);
    expect(glyphs.size).toBe(4);
  });

  it("a status takes its screen's word and a second line", () => {
    render(
      <StatusSymbol
        status="absent"
        word="Not approved"
        detail="Luke Anders · Monday, November 2"
      />,
    );
    expect(
      screen.getByRole("button", {
        name: "Not approved. Luke Anders · Monday, November 2",
      }),
    ).toBeInTheDocument();
  });

  it("a header's close and ... are named for their page, and it has one h1", () => {
    render(<PaneHeader title="Calendar" more={ENTRIES} onClose={() => {}} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Calendar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "More for Calendar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close Calendar" }),
    ).toBeInTheDocument();
  });

  it("a page under another keeps its own name as the h1 and goes back by its crumb", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(
      <PaneHeader
        title="Wash the kitchen rags"
        back={{ to: "Calendar", onBack }}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Wash the kitchen rags" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to Calendar" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
