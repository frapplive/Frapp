import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emojiSources, notoPath } from "@/tests/emoji";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { HoverWords } from "@repo/ui/web/hover-word";
import { Pane, PaneBody } from "./pane";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaneFrameContext, type PaneFrame } from "./pane-frame";
import { FilterButton, NewButton, PaneHeader } from "./pane-header";
import { backLabel, CONTROL_WORDS, moreLabel } from "@repo/validation";
import { Picker } from "@repo/ui/web/picker";
import { ViewSwitch } from "@repo/ui/web/segments";

/** The width the header is measured at; `null` is jsdom's, unmeasured. */
const width = vi.hoisted(() => ({ current: null as number | null }));
vi.mock("./element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: width.current }),
}));

/** Whether the controls crowd the title, as the browser would measure it. */
const crowded = vi.hoisted(() => ({ current: false }));
/** Whether they run past its edge, the same way. */
const overflows = vi.hoisted(() => ({ current: false }));
/** Whether the meta line has no room for its count and links. */
const lineCrowded = vi.hoisted(() => ({ current: false }));
/** Whether its search has too little room to read what is typed. */
const squeezed = vi.hoisted(() => ({ current: false }));
/** What a header still cuts: its name or its action, a count of folds until it is whole. */
const cuts = vi.hoisted(() => ({ line: false, name: 0, action: 0 }));
/** How wide it stands this moment: as it is measured, unless a test says. */
const now = vi.hoisted(() => ({ current: null as number | null }));
vi.mock("./header-fit", () => ({
  widthNow: () => now.current ?? width.current ?? 1,
  titleCrowded: () => crowded.current || overflows.current || cuts.name-- > 0,
  rowOverflows: () => overflows.current,
  metaLineCrowded: () => lineCrowded.current,
  lineCut: () => cuts.line,
  searchSqueezed: () => squeezed.current,
  wordsCut: () => cuts.action-- > 0,
}));

/**
 * The quiet line beside or under a page's title (`meta`) carries a person's
 * name in a direct conversation, so its emoji draw as Noto's (#6796).
 */
afterEach(() => {
  cleanup();
  width.current = null;
  crowded.current = false;
  lineCrowded.current = false;
  squeezed.current = false;
  now.current = null;
  cuts.line = false;
  cuts.name = 0;
  cuts.action = 0;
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
describe("a pane header's ways", () => {
  const nothing = () => undefined;
  const FRAME: PaneFrame = {
    spot: "middle",
    aside: false,
    taken: false,
    room: true,
    back: { to: "Calendar", onBack: nothing },
    onClose: null,
    resize: { to: "larger", onResize: nothing },
    top: true,
    cameBack: () => false,
    onNamed: nothing,
    onCovered: () => nothing,
    onOwnPane: nothing,
    onClearSide: nothing,
  };

  it("draws a page's own arrow before the title it keeps, in place of the shell's, and leaves by it on Escape", async () => {
    const onBack = vi.fn();
    render(
      <PaneFrameContext value={FRAME}>
        <PaneHeader title="Kai Reyes" arrow={{ to: "Messages", onBack }} />
      </PaneFrameContext>,
    );
    expect(screen.getByRole("heading", { name: "Kai Reyes" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: backLabel("Calendar") }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: backLabel("Messages") }),
    );
    await userEvent.keyboard("{Escape}");
    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it('keeps one order: what it opens, its main action, expand, "..." and close', () => {
    render(
      <PaneFrameContext value={{ ...FRAME, back: null, onClose: nothing }}>
        <PaneHeader
          title="Kai Reyes"
          panes={<IconButton symbol="search" label="Search" />}
          action={<Button label="Add" />}
          more={[
            { icon: "pin", label: "Mute", track: "mute", onSelect: nothing },
          ]}
          moreSays="More for this conversation"
        />
      </PaneFrameContext>,
    );
    expect(
      screen
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? "Add"),
    ).toEqual([
      "Search",
      "Add",
      `${CONTROL_WORDS.expand} Kai Reyes`,
      "More for this conversation",
      `${CONTROL_WORDS.close} Kai Reyes`,
    ]);
    expect(moreLabel("Kai Reyes")).not.toBe("More for this conversation");
  });
});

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
            <Button label="Invite" variant="main" foldsTo="invite" />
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
    expect(create).toHaveClass("ui-button-frame--size-folded");
    expect(
      screen.getByRole("button", { name: "Invite" }).querySelector("svg"),
    ).toHaveAttribute("data-symbol", "invite");
    // Two views fold to the picker, so no tab list is drawn.
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("button", { name: /Lists/ })).toBeInTheDocument();
    // The quiet line is left out, so the title keeps its letters.
    expect(screen.queryByText("64 open")).toBeNull();
  });

  it("keeps the words and the switch in a wide header", () => {
    width.current = 1000;
    render(header());
    expect(
      screen.getByRole("button", { name: "New prospect" }),
    ).not.toHaveClass("ui-button-frame--size-folded");
    expect(document.querySelector("[data-symbol=invite]")).toBeNull();
    expect(screen.getByRole("tablist", { name: "Lists" })).toBeInTheDocument();
  });

  it("never folds tight in a side pane, which is always that narrow", () => {
    width.current = 360;
    render(<Pane width="side">{header()}</Pane>);
    expect(screen.getByText("64 open")).toBeInTheDocument();
    expect(document.querySelector("[data-symbol=invite]")).toBeNull();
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

  it("shows a folded menu trigger's word, which it has no room for", () => {
    width.current = 360;
    render(
      <HoverWords>
        <PaneHeader
          title="Sam"
          action={
            <Button
              label="Record answer"
              variant="main"
              foldsTo="vote"
              opensMenu
            />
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

  it("lets a tight action with nothing to fold to cut its words, not run past the edge", () => {
    width.current = 360;
    render(
      <PaneHeader
        title="Task"
        action={<Button label="Mark as done for everyone" variant="main" />}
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
        action={<ButtonLink label="Download" href="/download" variant="main" />}
      />,
    );
    expect(screen.getByRole("link", { name: "Download" })).toHaveTextContent(
      "Download",
    );
  });

  it("keeps a two-view switch in a header that is only narrow", () => {
    width.current = 600;
    render(header());
    expect(screen.getByRole("tablist", { name: "Lists" })).toBeInTheDocument();
    expect(document.querySelector("[data-symbol=invite]")).toBeNull();
    // The quiet line gives way before the title does.
    expect(screen.getByText("64 open")).toHaveClass("fr:truncate");
  });
});

/**
 * At a phone's 375 or 390 the conversation header, Recruitment's and the
 * Directory's lost their titles to their controls (#6763). The title holds a
 * floor of its own and the line under a face's title is left out. When the
 * controls still crowd the title (`titleCrowded`, mocked: jsdom lays nothing
 * out), the panes' symbols, the views, Filter and the search go behind one
 * "...", a step at a time, so the row never runs past the header's edge.
 */
describe("a pane header at a phone's width", () => {
  const twoViews = (onChange: (value: string) => void = () => {}) => (
    <ViewSwitch
      label="Lists"
      views={[
        { value: "board", label: "Board" },
        { value: "list", label: "List" },
      ]}
      value="board"
      onChange={onChange}
    />
  );
  const conversation = ({
    more,
    onView,
    panes,
  }: {
    more?: { label: string; onSelect?: () => void }[];
    onView?: (value: string) => void;
    panes?: ReactNode;
  } = {}) => (
    <HoverWords>
      <PaneHeader
        title="# general"
        meta="26 members"
        lead={<span data-testid="lead" />}
        views={twoViews(onView)}
        filter={
          <FilterButton count={1}>
            <span />
          </FilterButton>
        }
        panes={
          panes ?? (
            <button type="button" onClick={() => {}}>
              Members
            </button>
          )
        }
        action={<NewButton thing="prospect" />}
        more={more?.map((entry) => ({
          onSelect: () => {},
          ...entry,
          icon: "mute",
        }))}
        onClose={() => {}}
      />
    </HoverWords>
  );
  const openTray = () => {
    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", {
        name: "More controls for # general",
      }),
    );
    return screen.getByRole("dialog", { name: "More controls for # general" });
  };

  it("gives the title a floor of its own, and keeps the face its size", () => {
    width.current = 390;
    render(conversation());
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "# general",
    });
    // The floor sits on the title's own box, a header item beside the face.
    const titleBox = heading.parentElement!;
    expect(titleBox).toHaveClass("fr:min-w-pane-title-floor", "fr:flex-1");
    expect(titleBox.parentElement).toBe(screen.getByRole("banner"));
    expect(screen.getByTestId("lead").parentElement).toHaveClass("fr:shrink-0");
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

  it('moves the panes and the views behind one "..." when they crowd the title, and keeps a Filter that is on, the main action and Close', () => {
    width.current = 390;
    crowded.current = true;
    render(conversation({ more: [{ label: "Mute" }] }));
    const header = screen.getByRole("banner");
    expect(
      within(header).queryByRole("button", { name: "Members" }),
    ).toBeNull();
    expect(within(header).queryByRole("button", { name: /Lists/ })).toBeNull();
    // The page's own "..." goes in with them: one "..." in the row.
    expect(
      within(header).queryByRole("button", { name: "More for # general" }),
    ).toBeNull();
    // Filter keeps its place, so its colour still says filters are on.
    expect(
      within(header).getByRole("button", { name: "Filter, 1 on" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "New prospect" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Close # general" }),
    ).toBeInTheDocument();

    const tray = openTray();
    // In the header's order: views, panes, then the page's "...".
    const order = [
      within(tray).getByRole("button", { name: /Lists/ }),
      within(tray).getByRole("button", { name: "Members" }),
      within(tray).getByRole("button", { name: "More for # general" }),
    ];
    order.slice(1).forEach((node, index) => {
      expect(
        order[index]!.compareDocumentPosition(node) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  it("folds a switch that comes after the header was measured", () => {
    // Directory's lists, once the page's first read answers.
    width.current = 375;
    crowded.current = false;
    const header = (views?: ReactNode) => (
      <HoverWords>
        <PaneHeader title="Directory" views={views} onClose={() => {}} />
      </HoverWords>
    );
    const { rerender } = render(header());
    crowded.current = true;
    rerender(header(twoViews()));
    expect(
      screen.getByRole("button", { name: "More controls for Directory" }),
    ).toBeInTheDocument();
  });

  it("folds nothing while the controls leave the title its room", () => {
    width.current = 390;
    crowded.current = false;
    render(conversation({ more: [{ label: "Mute" }] }));
    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("button", { name: "Members" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "More for # general" }),
    ).toBeInTheDocument();
    expect(
      within(header).queryByRole("button", {
        name: "More controls for # general",
      }),
    ).toBeNull();
  });

  it("folds one thing at a time for the page's name at any width, and no more than it takes", () => {
    const shown = (at: number, folds: number) => {
      cleanup();
      width.current = at;
      cuts.name = folds;
      render(
        <HoverWords>
          <PaneHeader
            title="Recruitment"
            meta="Spring"
            views={twoViews()}
            search={{ value: "", onChange: () => {} }}
            filter={
              <FilterButton>
                <span />
              </FilterButton>
            }
            action={<NewButton thing="season" />}
            more={[{ label: "Seasons", icon: "mute", onSelect: () => {} }]}
          />
        </HoverWords>,
      );
      const header = within(screen.getByRole("banner"));
      const button = (name: string | RegExp) =>
        header.queryByRole("button", { name });
      return [
        header.queryByText("Spring") && "line",
        header.queryByRole("searchbox") && "search field",
        header.queryByRole("tablist") && "switch",
        button(/^Lists/) && "picker",
        button("Search") && "search",
        button("Filter") && "filter",
        button("New season")?.querySelector("svg") ? "glyph" : "New season",
        button("More for Recruitment") && "...",
        button("More controls for Recruitment") && "... with more",
      ].filter(Boolean);
    };
    const symbols = ["search", "filter"];
    const wide = ["line", "search field", "switch", "filter", "New season"];
    expect(shown(900, 0)).toEqual([...wide, "..."]);
    expect(shown(900, 1)).toEqual([...wide.slice(1), "..."]);
    for (const [at, narrowed] of [
      [900, 2],
      [600, 1],
    ] as const) {
      const after = (folds: number) => shown(at, narrowed + folds);
      expect(after(0)).toEqual(["switch", ...symbols, "New season", "..."]);
      expect(after(1)).toEqual(["picker", ...symbols, "New season", "..."]);
      expect(after(2)).toEqual(["picker", ...symbols, "glyph", "..."]);
      expect(after(3)).toEqual([...symbols, "glyph", "... with more"]);
      expect(after(4)).toEqual(["search", "glyph", "... with more"]);
      expect(after(5)).toEqual(["glyph", "... with more"]);
    }
    expect(shown(390, 0)).toEqual(["picker", ...symbols, "glyph", "..."]);
    expect(shown(390, 2)).toEqual(["search", "glyph", "... with more"]);
  });

  it('keeps a lone Filter or search, which a "..." as wide would only hide', () => {
    width.current = 390;
    crowded.current = true;
    const { rerender } = render(
      <PaneHeader
        title="Resources"
        search={{ value: "", onChange: () => {} }}
      />,
    );
    expect(screen.getByRole("button", { name: "Search" })).toBeVisible();
    // Two make room in one "...".
    rerender(
      <PaneHeader
        title="Resources"
        search={{ value: "", onChange: () => {} }}
        filter={
          <FilterButton>
            <span />
          </FilterButton>
        }
      />,
    );
    expect(screen.queryByRole("button", { name: "Search" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "More controls for Resources" }),
    ).toBeVisible();
  });

  it('opens the search from behind the "...", and gives the focus back there', async () => {
    const user = userEvent.setup();
    width.current = 390;
    crowded.current = true;
    render(
      <PaneHeader
        title="Recruitment"
        search={{ value: "", onChange: () => {} }}
        more={[{ label: "Seasons", icon: "mute", onSelect: () => {} }]}
      />,
    );
    const dots = () =>
      screen.getByRole("button", { name: "More controls for Recruitment" });
    await user.click(dots());
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByRole("searchbox")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(dots()).toHaveFocus();
  });

  it("measures its title again once it has another name", () => {
    width.current = 600;
    crowded.current = true;
    const header = (title: string) => (
      <PaneHeader title={title} action={<NewButton thing="poll" />} />
    );
    const glyph = () => document.querySelector("[data-symbol=plus]");
    const { rerender } = render(header("A channel with a long name"));
    expect(glyph()).not.toBeNull();
    crowded.current = false;
    rerender(header("general"));
    expect(glyph()).toBeNull();
  });

  it("folds them while narrow once they run past the edge, also late", () => {
    width.current = 570;
    overflows.current = false;
    const header = (action?: ReactNode) => (
      <HoverWords>
        <PaneHeader
          title="Recruitment"
          views={twoViews()}
          action={action}
          onClose={() => {}}
        />
      </HoverWords>
    );
    const { rerender } = render(header());
    const more = () =>
      screen.queryByRole("button", { name: "More controls for Recruitment" });
    expect(more()).toBeNull();
    // The page's action comes with its data, after the first draw.
    overflows.current = true;
    rerender(header(<button type="button">Share form</button>));
    expect(more()).not.toBeNull();
    overflows.current = false;
  });

  it("leaves its arrow without words before a control runs past the edge", () => {
    // jsdom lays nothing out: that the row then fits is the browser's to show.
    width.current = 264;
    const header = (
      <PaneHeader
        title="Chapter Meeting"
        titleHidden
        back={{ to: "Meetings", onBack: () => {} }}
        action={<Button label="Save" variant="main" />}
        more={[{ label: "Copy link", icon: "link", onSelect: () => {} }]}
      />
    );
    const { rerender } = render(header);
    expect(screen.getByText("Meetings")).toBeInTheDocument();
    crowded.current = true;
    overflows.current = true;
    rerender(<div>{header}</div>);
    expect(screen.queryByText("Meetings")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Back to Meetings" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    overflows.current = false;
  });

  it("draws a wide header narrow while its views cut the title, before any goes behind the dots", () => {
    width.current = 758;
    cuts.name = 1;
    render(
      <HoverWords>
        <PaneHeader
          title="Directory"
          views={
            <ViewSwitch
              label="Lists"
              views={["Actives", "Alumni", "Invited"].map((label) => ({
                value: label,
                label,
              }))}
              value="Actives"
              onChange={() => {}}
            />
          }
          onClose={() => {}}
        />
      </HoverWords>,
    );
    // One picker naming the list shown, not three tabs.
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("Actives")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More controls for Directory" }),
    ).toBeNull();
  });

  it("draws a wide header narrow before its views squeeze the search to nothing", () => {
    const header = () => (
      <PaneHeader
        title="Rush"
        meta="28 open"
        views={
          <ViewSwitch
            label="Views"
            views={["Board", "List", "Summary"].map((label) => ({
              value: label,
              label,
            }))}
            value="Board"
            onChange={() => {}}
          />
        }
        search={{ value: "", onChange: () => {} }}
      />
    );
    width.current = 918;
    const { rerender } = render(header());
    // The search narrows for the quiet line, not the line for the search.
    expect(screen.getByText("28 open").closest("div.fr\\:grow")).toHaveClass(
      "fr:shrink-0",
    );
    expect(screen.getByRole("searchbox")).toBeVisible();
    width.current = 758;
    squeezed.current = true;
    rerender(header());
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Search" })).toBeVisible();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("28 open")).toBeVisible();
  });

  it('never draws a "..." with nothing in it: a slot that draws nothing stays', () => {
    // Resources' panes for a member who can't manage: an element that
    // renders nothing, and one view, which draws no switch.
    function Nothing() {
      return null;
    }
    width.current = 390;
    crowded.current = true;
    render(
      <PaneHeader
        title="Resources"
        views={
          <ViewSwitch
            label="Lists"
            views={[{ value: "documents", label: "Documents" }]}
            value="documents"
            onChange={() => {}}
          />
        }
        panes={
          <>
            {null}
            <Nothing />
          </>
        }
        more={[{ label: "Mute", icon: "mute", onSelect: () => {} }]}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "More controls for Resources" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "More for Resources" }),
    ).toBeInTheDocument();
  });

  it("keeps a control that is on in the row, as Messages' compose with a kept draft", () => {
    width.current = 390;
    crowded.current = true;
    render(
      <PaneHeader
        title="Messages"
        panes={
          <IconButton label="Draft kept" tone="on" onClick={() => {}}>
            <span />
          </IconButton>
        }
      />,
    );
    expect(
      screen.getByRole("button", { name: "Draft kept" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More controls for Messages" }),
    ).toBeNull();
  });

  it('wears the on colour on its "..." once a control behind it is on', async () => {
    function Keep() {
      const [on, setOn] = useState(false);
      return (
        <IconButton
          label="Keep draft"
          tone={on ? "on" : "plain"}
          onClick={() => setOn(true)}
        >
          <span />
        </IconButton>
      );
    }
    width.current = 390;
    crowded.current = true;
    render(conversation({ panes: <Keep /> }));
    const trigger = screen.getByRole("button", {
      name: "More controls for # general",
    });
    expect(trigger).not.toHaveAttribute("data-tone");
    const tray = openTray();
    fireEvent.click(within(tray).getByRole("button", { name: "Keep draft" }));
    // A control that does its thing closes the row behind it.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveAttribute("data-tone", "on");
  });

  it("closes once a view is picked from the picker it holds", async () => {
    const user = userEvent.setup();
    const onView = vi.fn();
    width.current = 390;
    crowded.current = true;
    render(conversation({ onView }));
    const tray = openTray();
    await user.click(within(tray).getByRole("button", { name: /Lists/ }));
    // Opening the list keeps the row open under it.
    expect(
      screen.getByRole("dialog", { name: "More controls for # general" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "List" }));
    expect(onView).toHaveBeenCalledWith("list");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "More controls for # general" }),
      ).toBeNull(),
    );
  });

  it("stays open under Filter while its choices are picked", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    width.current = 390;
    crowded.current = true;
    render(
      <PaneHeader
        title="Recruitment"
        filter={
          <FilterButton>
            <Picker
              label="Class"
              value="any"
              onChange={onPick}
              options={[
                { value: "any", label: "Any class" },
                { value: "2029", label: "2029" },
              ]}
            />
          </FilterButton>
        }
        more={[{ label: "Seasons", icon: "mute", onSelect: () => {} }]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "More controls for Recruitment" }),
    );
    await user.click(screen.getByRole("button", { name: "Filter" }));
    await user.click(screen.getByRole("button", { name: /^Class/ }));
    await user.click(screen.getByRole("option", { name: "2029" }));
    expect(onPick).toHaveBeenCalledWith("2029");
    // Long enough for the row to have closed, as a pick in its own list does.
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.getByRole("dialog", { name: "Filter" })).toBeInTheDocument();
  });

  it('closes once a row of the page\'s own "..." is picked', async () => {
    const user = userEvent.setup();
    const onMute = vi.fn();
    width.current = 390;
    crowded.current = true;
    render(conversation({ more: [{ label: "Mute", onSelect: onMute }] }));
    const tray = openTray();
    await user.click(
      within(tray).getByRole("button", { name: "More for # general" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Mute" }));
    expect(onMute).toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "More controls for # general" }),
      ).toBeNull(),
    );
  });

  it('keeps the page\'s own "..." in the row when there is nothing to fold', () => {
    width.current = 390;
    crowded.current = true;
    render(
      <PaneHeader
        title="Task"
        more={[{ label: "Mute", icon: "mute", onSelect: () => {} }]}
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

/** Its expand and its X always show, and its name comes before the rest (#9526). */
describe("a pane header at the side", () => {
  const conversation = () => (
    <HoverWords>
      <Pane width="side">
        <PaneHeader
          title="# general"
          meta="26 members"
          panes={<IconButton symbol="people" label="Members" />}
          action={<NewButton thing="poll" />}
          more={[{ label: "Mute", icon: "mute", onSelect: () => {} }]}
          onClose={() => {}}
        />
      </Pane>
    </HoverWords>
  );
  const named = () =>
    within(screen.getByRole("banner"))
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? button.textContent);

  it("draws everything while it fits", () => {
    render(conversation());
    expect(screen.getByText("26 members")).toBeInTheDocument();
    expect(named()).toEqual([
      "Members",
      "New poll",
      "More for # general",
      "Close # general",
    ]);
  });

  it("leaves out the quiet words first", () => {
    cuts.line = true;
    render(conversation());
    expect(screen.queryByText("26 members")).toBeNull();
    expect(named()).toContain("Members");
  });

  it("then puts its panes behind the dots, and last keeps only its action's glyph", () => {
    cuts.name = 1;
    const { unmount } = render(conversation());
    expect(named()).toEqual([
      "New poll",
      "More controls for # general",
      "Close # general",
    ]);
    expect(document.querySelector("[data-symbol=plus]")).toBeNull();
    unmount();
    cuts.name = 2;
    render(conversation());
    expect(document.querySelector("[data-symbol=plus]")).not.toBeNull();
  });

  it("leaves out where its arrow goes before a control's words are cut", () => {
    width.current = 296;
    for (const at of ["side", "fill"] as const) {
      cuts.action = 1;
      render(
        <Pane width={at}>
          <PaneHeader
            title="Sigma Tau"
            titleHidden
            back={{ to: "Northfield", onBack: () => {} }}
            action={<Button label="Accept" />}
          />
        </Pane>,
      );
      expect(screen.queryByText("Northfield")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Back to Northfield" }),
      ).toBeVisible();
      cleanup();
    }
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
 * Recruitment's "2 joined" and "23 closed" ride on the quiet line. Tight, the
 * line is left out, so the links move into More and stay one step away (#7817).
 */
describe("a pane header's meta links", () => {
  const joined = vi.fn();
  const closed = vi.fn();
  const header = () => (
    <HoverWords>
      <PaneHeader
        title="Rush"
        meta="64 open"
        metaLinks={[
          { label: "2 joined", onSelect: joined },
          { label: "23 closed", onSelect: closed },
        ]}
      />
    </HoverWords>
  );

  it("are drawn after the quiet line when there is room, with no More", () => {
    width.current = 1000;
    render(header());
    expect(
      screen.getByText(/64 open/, { selector: "p" }).parentElement,
    ).toHaveTextContent(/^64 open\s*2 joined\s*23 closed$/);
    fireEvent.click(screen.getByRole("button", { name: "2 joined" }));
    expect(joined).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "23 closed" }));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /more/i })).toBeNull();
  });

  it("move into More while they don't fit beside the title, and come back once they do", async () => {
    const user = userEvent.setup();
    width.current = 576;
    lineCrowded.current = true;
    const { rerender } = render(header());
    expect(screen.queryByRole("button", { name: "2 joined" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /more/i }));
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent),
    ).toEqual(["2 joined", "23 closed"]);
    await user.keyboard("{Escape}");
    width.current = 1100;
    lineCrowded.current = false;
    rerender(header());
    expect(screen.getByRole("button", { name: "2 joined" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /more/i })).toBeNull();
  });

  it("stay in the line while the page is out of sight, where nothing has a width, and are measured once it is back", () => {
    width.current = 1100;
    const { rerender } = render(header());
    now.current = 0;
    lineCrowded.current = true;
    rerender(header());
    expect(screen.getByRole("button", { name: "2 joined" })).toBeVisible();
    now.current = null;
    rerender(header());
    expect(screen.queryByRole("button", { name: "2 joined" })).toBeNull();
  });

  it("come back after a record beside the page is left, though they folded before its width was said", () => {
    width.current = 1100;
    const { rerender } = render(header());
    now.current = 758;
    lineCrowded.current = true;
    rerender(header());
    expect(screen.queryByRole("button", { name: "2 joined" })).toBeNull();
    now.current = null;
    lineCrowded.current = false;
    rerender(header());
    expect(screen.getByRole("button", { name: "2 joined" })).toBeVisible();
  });

  it("fold the search, then the main action, then the count, for a title with no more room", () => {
    width.current = 900;
    lineCrowded.current = true;
    render(
      <HoverWords>
        <PaneHeader
          title="Rush"
          meta="64 open"
          metaLinks={[{ label: "23 closed", onSelect: closed }]}
          search={{ value: "", onChange: () => {} }}
          action={<NewButton thing="prospect" />}
        />
      </HoverWords>,
    );
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Search" })).toBeVisible();
    expect(screen.getByRole("button", { name: "New prospect" })).toHaveClass(
      "ui-button-frame--size-folded",
    );
    expect(screen.queryByText("64 open")).toBeNull();
    expect(screen.getByRole("heading", { name: "Rush" })).toBeVisible();
  });

  it("fold before the views do in a narrow header that runs past its edge", () => {
    width.current = 600;
    lineCrowded.current = true;
    overflows.current = true;
    render(
      <HoverWords>
        <PaneHeader
          title="Rush"
          meta="64 open"
          metaLinks={[{ label: "23 closed", onSelect: closed }]}
          views={
            <ViewSwitch
              label="Views"
              views={[
                { value: "board", label: "Board" },
                { value: "list", label: "List" },
              ]}
              value="board"
              onChange={() => {}}
            />
          }
        />
      </HoverWords>,
    );
    // One "...", holding the views and the link; the count is left out.
    expect(
      screen.getByRole("button", { name: "More controls for Rush" }),
    ).toBeVisible();
    expect(screen.queryByText("64 open")).toBeNull();
    expect(screen.queryByRole("button", { name: "23 closed" })).toBeNull();
    overflows.current = false;
  });

  it("move into More when the header folds tight", async () => {
    const user = userEvent.setup();
    width.current = 360;
    closed.mockClear();
    render(<Pane>{header()}</Pane>);
    expect(screen.queryByText(/64 open/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /more/i }));
    expect(
      screen.getByRole("menuitem", { name: "2 joined" }),
    ).toBeInTheDocument();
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

  it("gives rows that need the room a side pane's edge (#7674)", () => {
    render(
      <Pane width="fill">
        <PaneBody tight data-testid="body" />
      </Pane>,
    );
    expect(screen.getByTestId("body")).toHaveClass("fr:px-side-pane-pad");
    expect(screen.getByTestId("body")).not.toHaveClass("fr:px-pane-pad");
  });
});
