import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/tokens";
import { IconButton } from "./icon-button";
import {
  ContextMenu,
  MoreMenu,
  MoreTray,
  moreEntry,
  type MenuEntry,
} from "./menu";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * One list draws in one order on web and on the phone (#6446's contract,
 * #6681): destructive rows last under a line, whatever order they came in.
 */
const GIVEN: MenuEntry[] = [
  {
    label: "Delete",
    icon: <Symbol name="delete" />,
    danger: true,
    onSelect: vi.fn(),
  },
  { label: "Rename", icon: <Symbol name="edit" />, onSelect: vi.fn() },
  { label: "Copy", icon: <Symbol name="copy" />, onSelect: vi.fn() },
];

/** The menu's rows and lines, top to bottom. */
const drawn = (menu: HTMLElement) =>
  Array.from(
    menu.querySelectorAll('[role="menuitem"], [role="separator"]'),
  ).map((node) =>
    node.getAttribute("role") === "separator" ? "line" : node.textContent,
  );

describe("a menu's order", () => {
  it("under its button, the destructive row comes last under a line", async () => {
    const user = userEvent.setup();
    render(<MoreMenu label="More for Spring budget" entries={GIVEN} />);
    await user.click(
      screen.getByRole("button", { name: "More for Spring budget" }),
    );
    expect(drawn(await screen.findByRole("menu"))).toEqual([
      "Rename",
      "Copy",
      "line",
      "Delete",
    ]);
  });

  it("on right click, the same", async () => {
    const user = userEvent.setup();
    render(
      <ContextMenu entries={GIVEN} label="More for Spring budget">
        <div>Spring budget</div>
      </ContextMenu>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("Spring budget"),
    });
    expect(drawn(await screen.findByRole("menu"))).toEqual([
      "Rename",
      "Copy",
      "line",
      "Delete",
    ]);
  });

  it("inside More, the same", async () => {
    const user = userEvent.setup();
    render(
      <MoreMenu
        label="More for Spring budget"
        entries={[
          { label: "Pin", icon: <Symbol name="edit" />, onSelect: vi.fn() },
          moreEntry(GIVEN),
        ]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "More for Spring budget" }),
    );
    const more = await screen.findByRole("menuitem", { name: "More" });
    act(() => more.focus());
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(2));
    const second = screen.getAllByRole("menu")[1]!;
    expect(drawn(second)).toEqual(["Rename", "Copy", "line", "Delete"]);
    expect(
      within(second).getByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
  });
});

describe("a menu row's symbol", () => {
  it("is muted, red on a destructive row, and off on one that can't be done, as on the phone", async () => {
    const user = userEvent.setup();
    render(
      <MoreMenu
        label="More for your account"
        entries={[
          { label: "Rename", icon: <Symbol name="edit" />, onSelect: vi.fn() },
          {
            label: "Leave",
            icon: <Symbol name="copy" />,
            danger: true,
            onSelect: vi.fn(),
          },
          {
            label: "Delete account",
            icon: <Symbol name="delete" />,
            danger: true,
            disabled: true,
            onSelect: vi.fn(),
          },
        ]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "More for your account" }),
    );
    const menu = await screen.findByRole("menu");
    const symbol = (name: string) =>
      within(menu)
        .getByRole("menuitem", { name })
        .querySelector('[aria-hidden="true"]');
    expect(symbol("Rename")).toHaveClass("fr:text-text-muted");
    expect(symbol("Leave")).toHaveClass("fr:text-bad");
    expect(symbol("Delete account")).toHaveClass("fr:text-text-off");
    expect(symbol("Delete account")).not.toHaveClass("fr:text-bad");
  });
});

describe("lazy menu entries", () => {
  it("builds entries only when MoreMenu opens", async () => {
    const user = userEvent.setup();
    const buildMore = vi.fn(() => GIVEN);
    render(<MoreMenu label="Lazy more" entries={buildMore} />);
    expect(buildMore).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Lazy more" }));
    expect(buildMore).toHaveBeenCalled();
    expect(drawn(await screen.findByRole("menu"))).toEqual([
      "Rename",
      "Copy",
      "line",
      "Delete",
    ]);
  });

  it("builds entries only when ContextMenu opens", async () => {
    const user = userEvent.setup();
    const buildContext = vi.fn(() => GIVEN);
    render(
      <ContextMenu entries={buildContext} label="Lazy context">
        <div>Right click target</div>
      </ContextMenu>,
    );
    expect(buildContext).not.toHaveBeenCalled();
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("Right click target"),
    });
    expect(buildContext).toHaveBeenCalled();
    expect(drawn(await screen.findByRole("menu"))).toEqual([
      "Rename",
      "Copy",
      "line",
      "Delete",
    ]);
  });
});

/**
 * Reply and Edit put the cursor in the message box (#8755). Run while the
 * menu is open, the menu holds the focus and drops it as it closes, which
 * left Edit with nowhere to type.
 */
describe("a row that puts the focus somewhere", () => {
  // By its label: an open menu hides the page behind it from roles.
  const field = () => screen.getByLabelText("Message");
  const entries = (movesFocus: boolean): MenuEntry[] => [
    {
      label: "Edit",
      icon: <Symbol name="edit" />,
      onSelect: () => field().focus(),
      movesFocus,
    },
    moreEntry([
      {
        label: "Quote",
        icon: <Symbol name="reply" />,
        onSelect: () => field().focus(),
        movesFocus,
      },
    ]),
  ];
  const under = (list: MenuEntry[]) => (
    <>
      <MoreMenu label="More for this message" entries={list} />
      <input aria-label="Message" />
    </>
  );
  const settled = () => act(() => new Promise((done) => setTimeout(done, 20)));

  it("keeps it there once its menu has closed", async () => {
    const user = userEvent.setup();
    render(under(entries(true)));
    await user.click(
      screen.getByRole("button", { name: "More for this message" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await settled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("keeps it from a list a row opens beside it", async () => {
    const user = userEvent.setup();
    render(under(entries(true)));
    screen.getByRole("button", { name: "More for this message" }).focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menuitem", { name: "Edit" });
    await user.keyboard("{ArrowDown}{ArrowRight}");
    await screen.findByRole("menuitem", { name: "Quote" });
    await user.keyboard("{Enter}");
    await settled();
    expect(field()).toHaveFocus();
  });

  it("runs the row from the menu's button, so what it opens can give the focus back", async () => {
    const user = userEvent.setup();
    let from: Element | null = null;
    render(
      <MoreMenu
        label="More for this message"
        entries={[
          {
            label: "Ask",
            icon: <Symbol name="reply" />,
            movesFocus: true,
            onSelect: () => {
              from = document.activeElement;
            },
          },
        ]}
      />,
    );
    const button = screen.getByRole("button", {
      name: "More for this message",
    });
    await user.click(button);
    await user.click(await screen.findByRole("menuitem", { name: "Ask" }));
    await settled();
    expect(from).toBe(button);
  });

  it("keeps it on right click too", async () => {
    const user = userEvent.setup();
    render(
      <>
        <ContextMenu entries={entries(true)}>
          <div>Spring budget</div>
        </ContextMenu>
        <input aria-label="Message" />
      </>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("Spring budget"),
    });
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await settled();
    expect(field()).toHaveFocus();
  });

  it("goes back to the menu's button from any other row, as before", async () => {
    const user = userEvent.setup();
    render(under(entries(false)));
    const button = screen.getByRole("button", {
      name: "More for this message",
    });
    await user.click(button);
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await settled();
    expect(button).toHaveFocus();
  });

  it("goes back to the menu's button from a row that moved nothing", async () => {
    // Reply in a thread, on the thread already open beside the conversation.
    const user = userEvent.setup();
    render(
      <MoreMenu
        label="More for this message"
        entries={[
          {
            label: "Reply in a thread",
            icon: <Symbol name="reply" />,
            movesFocus: true,
            onSelect: vi.fn(),
          },
        ]}
      />,
    );
    const button = screen.getByRole("button", {
      name: "More for this message",
    });
    await user.click(button);
    await user.click(
      await screen.findByRole("menuitem", { name: "Reply in a thread" }),
    );
    await settled();
    expect(button).toHaveFocus();
  });
});

describe("a list a row opens, in a window too narrow for it beside the menu (#9039)", () => {
  beforeEach(() => {
    vi.stubGlobal("innerWidth", size.windowRail - 1);
    picked.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const picked = vi.fn();
  const STATUS: MenuEntry[] = [
    { label: "Copy", icon: <Symbol name="copy" />, onSelect: vi.fn() },
    {
      label: "Online",
      icon: <Symbol name="edit" />,
      onSelect: vi.fn(),
      submenu: [
        {
          label: "Away",
          icon: <Symbol name="edit" />,
          onSelect: vi.fn(),
          disabled: true,
        },
        { label: "Idle", icon: <Symbol name="edit" />, onSelect: picked },
        {
          label: "Do Not Disturb",
          icon: <Symbol name="edit" />,
          onSelect: vi.fn(),
          submenu: [
            {
              label: "For 1 hour",
              icon: <Symbol name="edit" />,
              onSelect: picked,
            },
          ],
        },
      ],
    },
  ];
  const row = (name: string) => screen.getByRole("menuitem", { name });
  const names = () =>
    screen
      .getAllByRole("menuitem")
      .map((item) => item.getAttribute("aria-label") ?? item.textContent);
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<MoreMenu label="Your menu" entries={STATUS} />);
    await user.click(screen.getByRole("button", { name: "Your menu" }));
    await screen.findByRole("menu");
  };

  it("takes the menu's place, a level at a time, and leads back to its row", async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(row("Online"));
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    expect(names()).toEqual([
      "Back from Online",
      "Away",
      "Idle",
      "Do Not Disturb",
    ]);
    // Its first choice that can be picked.
    expect(row("Idle")).toHaveFocus();

    await user.click(row("Do Not Disturb"));
    expect(names()).toEqual(["Back from Do Not Disturb", "For 1 hour"]);

    await user.click(row("Back from Do Not Disturb"));
    expect(row("Do Not Disturb")).toHaveFocus();
    await user.click(row("Back from Online"));
    expect(names()).toEqual(["Copy", "Online"]);
    expect(row("Online")).toHaveFocus();
  });

  it("is walked with the arrows, and Escape leaves the list before the menu", async () => {
    const user = userEvent.setup();
    await open(user);
    act(() => row("Online").focus());
    await user.keyboard("{ArrowRight}");
    expect(row("Idle")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(row("Online")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(row("Idle")).toHaveFocus();
    // The menu itself has the focus once a pointer has left its rows.
    act(() => screen.getByRole("menu").focus());
    await user.keyboard("{ArrowLeft}");
    expect(row("Online")).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    expect(row("Online")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("does what a choice does and closes, and opens on its own rows again", async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(row("Online"));
    await user.click(row("Idle"));
    expect(picked).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Your menu" }));
    expect(names()).toEqual(["Copy", "Online"]);
  });

  it("picks nothing with the second click of a double click", async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(row("Online"));
    fireEvent.click(row("Idle"), { detail: 2 });
    expect(row("Idle")).toBeInTheDocument();
    expect(picked).not.toHaveBeenCalled();
  });

  it("does the same on right click", async () => {
    const user = userEvent.setup();
    render(
      <ContextMenu entries={STATUS} label="Your menu">
        <div>You</div>
      </ContextMenu>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("You"),
    });
    await user.click(await screen.findByRole("menuitem", { name: "Online" }));
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    expect(row("Idle")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(row("Online")).toHaveFocus();
  });

  it("keeps a header's folded row open while its menu is walked", async () => {
    const user = userEvent.setup();
    render(
      <MoreTray label="More controls for Rush">
        <MoreMenu label="Your menu" entries={STATUS} />
        <IconButton label="Search">
          <Symbol name="search" />
        </IconButton>
      </MoreTray>,
    );
    await user.click(
      screen.getByRole("button", { name: "More controls for Rush" }),
    );
    await user.click(await screen.findByRole("button", { name: "Your menu" }));
    await user.click(row("Online"));
    await user.click(row("Back from Online"));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(names()).toEqual(["Copy", "Online"]);
    await user.click(row("Copy"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Search" })).toBeNull(),
    );
  });
});
