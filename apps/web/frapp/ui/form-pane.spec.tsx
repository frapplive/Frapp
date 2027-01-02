import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FormTitle } from "@repo/ui/web/form-title";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { FormPane, PropertyRow, useFocusFirst } from "./form-pane";
import { PaneFrameContext, type PaneFrame } from "./pane-frame";

const Form = () => (
  <FormTitle
    ref={useFocusFirst()}
    label="Question"
    value="Which weekend"
    maxLength={200}
    onChange={vi.fn()}
  />
);

it("opens with the cursor after the words the title already has", () => {
  const place = vi.spyOn(HTMLTextAreaElement.prototype, "setSelectionRange");
  render(<Form />);
  const title = screen.getByRole("textbox", { name: "Question" });
  expect(title).toHaveFocus();
  // jsdom puts it there by itself, where a browser starts before the words.
  expect(place).toHaveBeenCalledWith(13, 13);
});

function Changed({
  pending,
  onDiscard,
}: {
  pending: boolean;
  onDiscard: () => void;
}) {
  return (
    <FormPane
      heading="New poll"
      actionLabel="Create poll"
      unmet={null}
      pending={pending}
      onAction={vi.fn()}
      restored={false}
      onDiscard={onDiscard}
      failure={null}
      title={<p>Which weekend</p>}
      guard={useUnsavedGuard({ changed: true })}
    />
  );
}

it.each([true, false])(
  "asks at its X unless what it holds is being sent: %s",
  async (pending) => {
    const onClose = vi.fn();
    const onDiscard = vi.fn();
    render(
      <PaneFrameContext
        value={
          {
            spot: "side",
            back: null,
            onClose,
            resize: null,
            top: true,
            cameBack: () => false,
            onNamed: vi.fn(),
            onOwnPane: vi.fn(),
            onClearSide: vi.fn(),
          } as unknown as PaneFrame
        }
      >
        <Changed pending={pending} onDiscard={onDiscard} />
      </PaneFrameContext>,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Close New poll" }),
    );
    expect(onClose).toHaveBeenCalledTimes(pending ? 1 : 0);
    expect(Boolean(screen.queryByRole("dialog"))).toBe(!pending);
    // Sent, it is the send's to let go of or to keep.
    expect(onDiscard).not.toHaveBeenCalled();
  },
);

// jsdom lays nothing out: a column that wraps is as wide as the widest thing
// in it, so a switch of four ran past the card.
it("holds what is stacked under a row's name to the row's width", () => {
  const { rerender } = render(
    <PropertyRow label="Each sends" stacked>
      <i data-testid="value" />
    </PropertyRow>,
  );
  const holder = () => screen.getByTestId("value").parentElement;
  expect(holder()).toHaveClass("fr:flex-col", "fr:items-stretch");
  expect(holder()).not.toHaveClass("fr:flex-wrap");
  rerender(
    <PropertyRow label="When">
      <i data-testid="value" />
    </PropertyRow>,
  );
  expect(holder()).toHaveClass("fr:flex-wrap");
});
