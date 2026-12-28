import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FormTitle } from "@repo/ui/web/form-title";
import { useFocusFirst } from "./form-pane";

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
