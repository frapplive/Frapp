import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * What the popover asks Radix to position it by. jsdom has no layout, so
 * this records the props; the browser proof is in the PR that set them
 * (a card opened on row 10 of a 60-row list, the list scrolled until
 * the row was gone; Radix's default carried the card to 264px above the
 * window, "always" held it at the window's edge).
 */
const positioned = vi.hoisted(() => ({
  props: [] as Record<string, unknown>[],
}));

vi.mock("@radix-ui/react-popover", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@radix-ui/react-popover")>();
  const { forwardRef } = await import("react");
  const Content = forwardRef<HTMLDivElement, Record<string, unknown>>(
    function RecordedContent(props, ref) {
      positioned.props.push(props);
      return <actual.Content ref={ref} {...props} />;
    },
  );
  return { ...actual, Content };
});

const { Popover } = await import("@repo/ui/web/popover");

describe("a popover's place", () => {
  it("stays inside the window when what opened it scrolls away", async () => {
    const user = userEvent.setup();
    render(
      <Popover label="Member" trigger={<button type="button">Open</button>}>
        <p>Card</p>
      </Popover>,
    );
    await user.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByText("Card");
    expect(positioned.props.at(-1)).toMatchObject({ sticky: "always" });
  });

  it("keeps its own scroll from running on into the page", async () => {
    const user = userEvent.setup();
    render(
      <Popover label="Member" trigger={<button type="button">Open</button>}>
        <p>Card</p>
      </Popover>,
    );
    await user.click(screen.getByRole("button", { name: "Open" }));
    const panel = (await screen.findByText("Card")).closest<HTMLElement>(
      "[data-radix-popper-content-wrapper] > *",
    );
    expect(panel?.className).toContain("fr:overscroll-contain");
    expect(panel).toHaveClass("ui-float-panel");
    // As wide as its words, so long ones would run it out of a narrow window.
    expect(panel).toHaveClass("fr:max-w-float-room-across");
  });
});

it("keeps the focus on the panel where its first control is a close mark", async () => {
  const user = userEvent.setup();
  render(
    <Popover
      focusPanel
      label="Channels"
      trigger={<button type="button">Open</button>}
    >
      <button type="button">Close While you were away</button>
    </Popover>,
  );
  await user.click(screen.getByRole("button", { name: "Open" }));
  expect(await screen.findByRole("dialog", { name: "Channels" })).toBe(
    document.activeElement,
  );
  await user.tab();
  expect(document.activeElement?.textContent).toBe("Close While you were away");
});

it("leaves the focus with what a press in it opened", async () => {
  function Notices() {
    const [open, setOpen] = useState(false);
    const card = useRef<HTMLButtonElement>(null);
    return (
      <>
        <Popover
          label="Notices"
          open={open}
          onOpenChange={setOpen}
          trigger={<button type="button">Bell</button>}
        >
          <button
            type="button"
            onClick={() => {
              card.current?.focus();
              setOpen(false);
            }}
          >
            Someone joined
          </button>
          <button type="button" onClick={() => setOpen(false)}>
            Done
          </button>
        </Popover>
        <button ref={card} type="button">
          Their card
        </button>
      </>
    );
  }
  const user = userEvent.setup();
  render(<Notices />);
  const closesWith = async (name: string) => {
    await user.click(screen.getByRole("button", { name: "Bell" }));
    await user.click(await screen.findByRole("button", { name }));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    return document.activeElement?.textContent;
  };
  expect(await closesWith("Someone joined")).toBe("Their card");
  expect(await closesWith("Done")).toBe("Bell");
});
