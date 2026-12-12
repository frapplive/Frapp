import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Copy, Pencil, Trash2 } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { ContextMenu, MoreMenu, moreEntry, type MenuEntry } from "./menu";

/**
 * One list draws in one order on web and on the phone (#6446's contract,
 * #6681): destructive rows last under a line, whatever order they came in.
 */
const GIVEN: MenuEntry[] = [
  { label: "Delete", icon: <Trash2 />, danger: true, onSelect: vi.fn() },
  { label: "Rename", icon: <Pencil />, onSelect: vi.fn() },
  { label: "Copy", icon: <Copy />, onSelect: vi.fn() },
];

/** The menu's rows and lines, top to bottom. */
const drawn = (menu: HTMLElement) =>
  Array.from(menu.querySelectorAll('[role="menuitem"], [role="separator"]')).map(
    (node) => (node.getAttribute("role") === "separator" ? "line" : node.textContent),
  );

describe("a menu's order", () => {
  it("under its button, the destructive row comes last under a line", async () => {
    const user = userEvent.setup();
    render(<MoreMenu label="More for Spring budget" entries={GIVEN} />);
    await user.click(screen.getByRole("button", { name: "More for Spring budget" }));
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
    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Spring budget") });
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
          { label: "Pin", icon: <Pencil />, onSelect: vi.fn() },
          moreEntry(GIVEN),
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More for Spring budget" }));
    const more = await screen.findByRole("menuitem", { name: "More" });
    act(() => more.focus());
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(2));
    const second = screen.getAllByRole("menu")[1]!;
    expect(drawn(second)).toEqual(["Rename", "Copy", "line", "Delete"]);
    expect(within(second).getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });
});

describe("a menu row's symbol", () => {
  it("is muted, red on a destructive row, and off on one that can't be done, as on the phone", async () => {
    const user = userEvent.setup();
    render(
      <MoreMenu
        label="More for your account"
        entries={[
          { label: "Rename", icon: <Pencil />, onSelect: vi.fn() },
          { label: "Leave", icon: <Copy />, danger: true, onSelect: vi.fn() },
          {
            label: "Delete account",
            icon: <Trash2 />,
            danger: true,
            disabled: true,
            onSelect: vi.fn(),
          },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More for your account" }));
    const menu = await screen.findByRole("menu");
    const symbol = (name: string) =>
      within(menu).getByRole("menuitem", { name }).querySelector('[aria-hidden="true"]');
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
