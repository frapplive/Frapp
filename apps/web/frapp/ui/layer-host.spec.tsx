import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";
import { ContextMenu, MoreMenu, moreEntry } from "./menu";
import { Popover } from "./popover";
import { Symbol } from "@repo/ui/web/symbol";
import { TimeField } from "./time-field";
import { Viewer } from "./viewer";

/**
 * A float opened inside a dialog takes the dialog's layer (#7685). On the
 * float layer it drew under the dialog's scrim, which took every press and
 * wheel over it. jsdom can't stack or scroll, so this pins the class; the
 * browser proof is `tests/visual/picker-scroll.spec.ts`.
 */
function TimeInDialog() {
  const [time, setTime] = useState<string | null>("09:00");
  return (
    <Dialog open onOpenChange={vi.fn()} title="Remind me">
      <TimeField label="Time" value={time} onChange={setTime} />
    </Dialog>
  );
}

/** The element Radix positions, whose z-index the panel's class sets. */
const panelOf = (node: HTMLElement) =>
  node.closest<HTMLElement>("[data-radix-popper-content-wrapper] > *");

describe("a float's layer", () => {
  it("is the float layer on a page", async () => {
    const user = userEvent.setup();
    render(
      <Popover label="Filters" trigger={<button type="button">Filters</button>}>
        <p>Rows</p>
      </Popover>,
    );
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const panel = panelOf(await screen.findByText("Rows"));
    expect(panel).toHaveClass("fr:z-float");
    expect(panel).not.toHaveClass("fr:z-dialog");
  });

  it("is the dialog's layer for a picker inside a dialog", async () => {
    const user = userEvent.setup();
    render(<TimeInDialog />);
    await user.click(screen.getByRole("button", { name: /^Time/ }));
    const panel = panelOf(await screen.findByRole("listbox"));
    expect(panel).toHaveClass("fr:z-dialog");
    expect(panel).not.toHaveClass("fr:z-float");
  });

  it("is the dialog's layer for a menu inside a viewer", async () => {
    const user = userEvent.setup();
    render(
      <Viewer open onClose={vi.fn()} label="Budget.pdf">
        <MoreMenu
          label="More for Budget.pdf"
          entries={[
            {
              label: "Rename",
              icon: <Symbol name="edit" />,
              onSelect: vi.fn(),
            },
          ]}
        />
      </Viewer>,
    );
    await user.click(
      screen.getByRole("button", { name: "More for Budget.pdf" }),
    );
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveClass("fr:z-dialog");
  });

  it("is the dialog's layer for a right-click menu and its submenu inside a dialog", async () => {
    const user = userEvent.setup();
    render(
      <Dialog open onOpenChange={vi.fn()} title="Roles">
        <ContextMenu
          label="More for Treasurer"
          entries={[
            moreEntry([
              {
                label: "Rename",
                icon: <Symbol name="edit" />,
                onSelect: vi.fn(),
              },
            ]),
          ]}
        >
          <div>Treasurer</div>
        </ContextMenu>
      </Dialog>,
    );
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("Treasurer"),
    });
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveClass("fr:z-dialog");
    await user.click(screen.getByRole("menuitem", { name: "More" }));
    const menus = await screen.findAllByRole("menu");
    expect(menus).toHaveLength(2);
    for (const each of menus) expect(each).toHaveClass("fr:z-dialog");
  });
});
