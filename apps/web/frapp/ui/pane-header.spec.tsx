import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
    // The small square, as the tight header's icon buttons are (#7817).
    expect(create).toHaveClass("fr:size-control-small");
    expect(screen.getByRole("button", { name: "Invite" })).toContainElement(
      screen.getByTestId("glyph"),
    );
    // Two views fold to the picker, so no tab list is drawn.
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

/**
 * Recruitment's "23 closed" rides on the quiet line. Tight, the line is left
 * out, so the link moves into More and stays one step away (#7817).
 */
describe("a pane header's meta link", () => {
  const closed = vi.fn();
  const header = () => (
    <HoverWords>
      <PaneHeader
        title="Rush"
        meta="64 open"
        metaLink={{ label: "23 closed", onSelect: closed }}
      />
    </HoverWords>
  );

  it("is drawn after the quiet line when there is room, with no More", () => {
    width.current = 1000;
    render(header());
    expect(
      screen.getByText(/64 open/, { selector: "p" }).parentElement,
    ).toHaveTextContent(/^64 open\s*·\s*23 closed$/);
    fireEvent.click(screen.getByRole("button", { name: "23 closed" }));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /more/i })).toBeNull();
  });

  it("moves into More when the header folds tight", async () => {
    const user = userEvent.setup();
    width.current = 360;
    closed.mockClear();
    render(<Pane>{header()}</Pane>);
    expect(screen.queryByText(/64 open/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /more/i }));
    await user.click(screen.getByRole("menuitem", { name: "23 closed" }));
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

/**
 * A pane's title starts where its body starts (#6769): `panePad`, or a side
 * pane's own edge.
 */
describe("a pane header's edge", () => {
  it.each([
    ["fill", "fr:pl-pane-pad", "fr:px-pane-pad"],
    ["side", "fr:pl-side-pane-pad", "fr:px-side-pane-pad"],
  ] as const)("in a %s pane, compact", (paneWidth, header, body) => {
    width.current = 1000;
    render(
      <Pane width={paneWidth}>
        <PaneHeader compact title="Members" />
        <PaneBody data-testid="body" />
      </Pane>,
    );
    expect(screen.getByRole("banner")).toHaveClass(header);
    expect(screen.getByTestId("body")).toHaveClass(body);
  });
});
