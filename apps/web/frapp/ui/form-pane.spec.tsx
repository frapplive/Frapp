import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FormTitle } from "@repo/ui/web/form-title";
import { PropertyRow, useFocusFirst } from "./form-pane";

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
