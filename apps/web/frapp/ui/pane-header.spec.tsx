import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emojiSources, notoPath } from "@/tests/emoji";
import { Button } from "./button";
import { HoverWords } from "./hover-word";
import { Pane, PaneBody } from "./pane";
import { NewButton, PaneHeader } from "./pane-header";
import { ViewSwitch } from "./segments";

/** The width the header is measured at; `null` is jsdom's, unmeasured. */
const width = vi.hoisted(() => ({ current: null as number | null }));
vi.mock("./element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: width.current }),
}));

/**
 * The quiet line beside or under a page's title (`meta`) carries a person's
 * name in a direct conversation, so its emoji draw as Noto's (#6796).
 */
afterEach(() => {
  cleanup();
  width.current = null;
});

describe("a pane header's meta line", () => {
  it.each([
    ["beside the title", false],
    ["under the title", true],
  ])("draws emoji %s as Noto's, keeping the characters", (_where, stacked) => {
    render(<PaneHeader title="Thread" meta="Sam 🏈" stacked={stacked} />);
    const line = screen.getByText(/^Sam/, { selector: "p" });
    expect(line).toHaveTextContent("Sam 🏈");
    expect(emojiSources(line)).toEqual([notoPath("🏈")]);
  });
});

describe("a pane header whose page draws its own title", () => {
  it("keeps the title for screen readers only (R8Member)", () => {
    render(<PaneHeader title="Cole Hartman" compact titleHidden />);
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Cole Hartman",
    });
    expect(heading).toHaveClass("fr:sr-only");
  });
});

/**
 * Beside a side pane in a narrow window the header is about 360 wide
 * (#7670): the main action drops to its glyph, a two-view switch folds to
 * its picker, and the quiet line beside the title is left out.
 */
describe("a pane header folded tight", () => {
  const views = [
    { value: "actives", label: "Actives", count: 23 },
    { value: "invited", label: "Invited" },
  ] as const;
  const header = () => (
    <HoverWords>
      <PaneHeader
        title="Directory"
        meta="64 open"
        views={
          <ViewSwitch
            label="Lists"
            views={views}
            value="actives"
            onChange={() => {}}
          />
        }
        action={
          <>
            <NewButton thing="prospect" />
            <Button variant="main" glyph={<span data-testid="glyph" />}>
              Invite
            </Button>
          </>
        }
      />
    </HoverWords>
  );

  it("draws the main actions as their glyphs, still named by their words", () => {
    width.current = 360;
    render(header());
    const create = screen.getByRole("button", { name: "New prospect" });
    expect(create.querySelector("svg")).not.toBeNull();
    expect(create).toHaveClass("fr:size-control");
    expect(screen.getByRole("button", { name: "Invite" })).toContainElement(
      screen.getByTestId("glyph"),
    );
    // The views go behind "...", folded to the picker, so no tab list is
    // drawn in the row (#6763).
    expect(screen.queryByRole("tablist")).toBeNull();
    // The quiet line is left out, so the title keeps its letters.
    expect(screen.queryByText("64 open")).toBeNull();
  });

  it("keeps the words and the switch in a wide header", () => {
    width.current = 1000;
    render(header());
    expect(screen.getByRole("button", { name: "New prospect" })).not.toHaveClass(
      "fr:size-control",
    );
    expect(screen.queryByTestId("glyph")).toBeNull();
    expect(screen.getByRole("tablist", { name: "Lists" })).toBeInTheDocument();
  });

  it("never folds tight in a side pane, which is always that narrow", () => {
    width.current = 360;
    render(<Pane width="side">{header()}</Pane>);
    expect(screen.getByText("64 open")).toBeInTheDocument();
    expect(screen.queryByTestId("glyph")).toBeNull();
  });

  it("keeps the focus on a main action as the header folds tight", () => {
    width.current = 1000;
    const { rerender } = render(header());
    const create = screen.getByRole("button", { name: "New prospect" });
    create.focus();
    width.current = 360;
    rerender(<>{header()}</>);
    expect(screen.getByRole("button", { name: "New prospect" })).toBe(create);
    expect(create).toHaveFocus();
  });

  it("shows a folded menu trigger's word, given as its glyph word", () => {
    width.current = 360;
    render(
      <HoverWords>
        <PaneHeader
          title="Sam"
          action={
            <Button variant="main" glyph={<span />} glyphWord="Record answer">
              Record answer <span aria-hidden="true">v</span>
            </Button>
          }
        />
      </HoverWords>,
    );
    const trigger = screen.getByRole("button", { name: /Record answer/ });
    // The hover word's machinery wraps it: Radix marks its trigger.
    expect(trigger).toHaveAttribute("data-state");
  });

  it("shows a folded action's words on hover, as an icon button's", async () => {
    width.current = 360;
    render(header());
    fireEvent.focus(screen.getByRole("button", { name: "New prospect" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "New prospect",
    );
  });

  it("lets a tight action without a glyph truncate its words, not run past the edge", () => {
    width.current = 360;
    render(
      <PaneHeader
        title="Task"
        action={<Button variant="main">Mark as done for everyone</Button>}
      />,
    );
    const button = screen.getByRole("button", {
      name: "Mark as done for everyone",
    });
    expect(button).toHaveClass("fr:shrink");
    expect(button).not.toHaveClass("fr:shrink-0");
    expect(button.firstElementChild).toHaveClass("fr:truncate");
  });

  it("leaves a button drawn as its link alone", () => {
    width.current = 360;
    render(
      <PaneHeader
        title="Files"
        action={
          <Button variant="main" asChild glyph={<span data-testid="glyph" />}>
            <a href="/download">Download</a>
          </Button>
        }
      />,
    );
    expect(screen.getByRole("link", { name: "Download" })).toHaveTextContent(
      "Download",
    );
    expect(screen.queryByTestId("glyph")).toBeNull();
  });

  it("keeps a two-view switch in a header that is only narrow", () => {
    width.current = 600;
    render(header());
    expect(screen.getByRole("tablist", { name: "Lists" })).toBeInTheDocument();
    expect(screen.queryByTestId("glyph")).toBeNull();
    // The quiet line gives way before the title does.
    expect(screen.getByText("64 open")).toHaveClass("fr:truncate");
  });
});

/**
 * At a phone's 375 or 390 the conversation header, Recruitment's and the
 * Directory's lost their titles to their controls (#6763). The title holds a
 * floor of its own, the line under a face's title is left out, and the views,
 * Filter and the panes' symbols go behind one "..." so the row never runs
 * past the header's edge.
 */
describe("a pane header at a phone's width", () => {
  const conversation = (more?: { label: string }[]) => (
    <HoverWords>
      <PaneHeader
        title="# general"
        meta="26 members"
        lead={<span data-testid="lead" />}
        views={
          <ViewSwitch
            label="Lists"
            views={[
              { value: "board", label: "Board" },
              { value: "list", label: "List" },
            ]}
            value="board"
            onChange={() => {}}
          />
        }
        filter={<button type="button">Filter</button>}
        panes={
          <button type="button" onClick={() => {}}>
            Members
          </button>
        }
        action={<NewButton thing="prospect" />}
        more={more?.map((entry) => ({
          ...entry,
          icon: <span />,
          onSelect: () => {},
        }))}
        onClose={() => {}}
      />
    </HoverWords>
  );

  it("gives the title a floor of its own, and keeps the face its size", () => {
    width.current = 390;
    render(conversation());
    const heading = screen.getByRole("heading", { level: 1, name: "# general" });
    // The floor sits on the title's own box, a header item beside the face.
    const titleBox = heading.parentElement!;
    expect(titleBox).toHaveClass("fr:min-w-pane-title-floor", "fr:flex-1");
    expect(titleBox.parentElement).toBe(screen.getByRole("banner"));
    expect(screen.getByTestId("lead").parentElement).toHaveClass(
      "fr:shrink-0",
    );
  });

  it("leaves out the line under a face's title when tight", () => {
    width.current = 390;
    render(conversation());
    expect(screen.queryByText("26 members")).toBeNull();
    cleanup();
    width.current = 1000;
    render(conversation());
    expect(screen.getByText("26 members")).toBeInTheDocument();
  });

  it("moves the views, Filter and the panes behind one \"...\", and keeps the main action and Close", () => {
    width.current = 390;
    render(conversation([{ label: "Mute" }]));
    const header = screen.getByRole("banner");
    expect(within(header).queryByRole("button", { name: "Filter" })).toBeNull();
    expect(within(header).queryByRole("button", { name: "Members" })).toBeNull();
    expect(within(header).queryByRole("button", { name: /Lists/ })).toBeNull();
    // The page's own "..." goes in with them: one "..." in the row.
    expect(
      within(header).queryByRole("button", { name: "More for # general" }),
    ).toBeNull();
    expect(
      within(header).getByRole("button", { name: "New prospect" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Close # general" }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(header).getByRole("button", {
        name: "More controls for # general",
      }),
    );
    const tray = screen.getByRole("dialog", {
      name: "More controls for # general",
    });
    // In the header's order: views, Filter, panes, then the page's "...".
    const order = [
      within(tray).getByRole("button", { name: /Lists/ }),
      within(tray).getByRole("button", { name: "Filter" }),
      within(tray).getByRole("button", { name: "Members" }),
      within(tray).getByRole("button", { name: "More for # general" }),
    ];
    order.slice(1).forEach((node, index) => {
      expect(
        order[index]!.compareDocumentPosition(node) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
    // A control that does its thing closes the row behind it.
    fireEvent.click(within(tray).getByRole("button", { name: "Members" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the controls in the row while the header is only narrow", () => {
    width.current = 600;
    render(conversation([{ label: "Mute" }]));
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Members" })).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "More for # general" }),
    ).toBeInTheDocument();
    expect(
      within(header).queryByRole("button", {
        name: "More controls for # general",
      }),
    ).toBeNull();
  });

  it("keeps the page's own \"...\" in the row when there is nothing to fold", () => {
    width.current = 390;
    render(
      <PaneHeader
        title="Task"
        more={[{ label: "Mute", icon: <span />, onSelect: () => {} }]}
      />,
    );
    expect(
      screen.getByRole("button", { name: "More for Task" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More controls for Task" }),
    ).toBeNull();
  });
});

describe("a pane's body", () => {
  // Tabs of different lengths made the page jump sideways as its scroll bar
  // came and went (Paul, 2026-12-14): the body holds the bar's room.
  it("holds its scroll bar's room", () => {
    render(<PaneBody data-testid="body" />);
    expect(screen.getByTestId("body").hasAttribute("data-scroll-gutter")).toBe(
      true,
    );
  });
});
