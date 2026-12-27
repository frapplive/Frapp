import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS } from "@repo/validation";
import { Field, SearchField, TextArea, TextField } from "@repo/ui/web/field";
import { OnHouseProvider } from "@repo/ui/web/stands-on";

/**
 * The field set (#6445): a field's label and error reach the control, the
 * error shows only when the screen passes one, and the search field clears
 * the way people expect.
 */
describe("Field", () => {
  it("names its control with its label", () => {
    render(
      <Field label="Major">
        <TextField defaultValue="Economics" />
      </Field>,
    );
    expect(screen.getByLabelText("Major")).toHaveValue("Economics");
  });

  it("names a text area the same way", () => {
    render(
      <Field label="Bio">
        <TextArea defaultValue="Sophomore from Rochester." />
      </Field>,
    );
    expect(screen.getByLabelText("Bio").tagName).toBe("TEXTAREA");
  });

  it("shows no error line, and marks nothing, until one is passed", () => {
    render(
      <Field label="Name">
        <TextField />
      </Field>,
    );
    const input = screen.getByLabelText("Name");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("ties a passed error to the control and marks it invalid", () => {
    render(
      <Field label="Name" error="Add your name">
        <TextField />
      </Field>,
    );
    const input = screen.getByLabelText("Name");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Add your name");
  });

  it("says what is wrong in the label's place over the house, and is still called by its label", () => {
    const box = (wrong: string | null) => (
      <OnHouseProvider value>
        <Field label="First name" wrong={wrong}>
          <TextField defaultValue="Casey3" />
        </Field>
      </OnHouseProvider>
    );
    const { rerender } = render(box(null));
    // There before its words are, which is what gets them read out.
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(screen.getByText("First name")).not.toHaveClass("fr:sr-only");
    rerender(box("Letters only"));
    expect(screen.getByRole("alert")).toHaveTextContent("Letters only");
    expect(screen.getByText("First name")).toHaveClass("fr:sr-only");
    const field = screen.getByRole("textbox", { name: "First name" });
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription("Letters only");
  });

  it("keeps a polite live region on the page before any error, so one that appears is announced (#6682)", () => {
    const { container, rerender } = render(
      <Field label="Name">
        <TextField />
      </Field>,
    );
    const region = container.querySelector("[aria-live]");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toBeEmptyDOMElement();

    rerender(
      <Field label="Name" error="Add your name">
        <TextField />
      </Field>,
    );
    // The same region, now holding the error: not a new one added with it.
    expect(container.querySelector("[aria-live]")).toBe(region);
    expect(region).toHaveTextContent("Add your name");
    expect(container.querySelectorAll("[aria-live]")).toHaveLength(1);

    rerender(
      <Field label="Name" error="Use 40 letters or fewer">
        <TextField />
      </Field>,
    );
    expect(region).toHaveTextContent("Use 40 letters or fewer");
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(
      "Use 40 letters or fewer",
    );

    rerender(
      <Field label="Name">
        <TextField />
      </Field>,
    );
    expect(region).toBeEmptyDOMElement();
    expect(screen.getByLabelText("Name")).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  it("is a plain text input by default, never a native date or time", () => {
    render(<TextField aria-label="Where" />);
    expect(screen.getByLabelText("Where")).toHaveAttribute("type", "text");
  });
});

function Search({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <SearchField
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      placeholder="Search 47 actives"
    />
  );
}

describe("SearchField", () => {
  it("is a search box named Search, with the screen's placeholder", () => {
    render(<Search />);
    const box = screen.getByRole("searchbox", { name: CONTROL_WORDS.search });
    expect(box).toHaveAttribute("placeholder", "Search 47 actives");
    // Not the browser's own search input, which draws its own clear.
    expect(box).toHaveAttribute("type", "text");
  });

  it("offers Clear search only once it holds text, and clearing keeps focus", async () => {
    const user = userEvent.setup();
    render(<Search />);
    const box = screen.getByRole("searchbox");
    expect(
      screen.queryByRole("button", { name: CONTROL_WORDS.clearSearch }),
    ).not.toBeInTheDocument();
    await user.type(box, "de");
    await user.click(
      screen.getByRole("button", { name: CONTROL_WORDS.clearSearch }),
    );
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
  });

  it("Escape clears what was typed and keeps the layer around it open", async () => {
    const user = userEvent.setup();
    const onOuterKey = vi.fn();
    render(
      <div onKeyDown={onOuterKey}>
        <Search />
      </div>,
    );
    const box = screen.getByRole("searchbox");
    await user.type(box, "de");
    onOuterKey.mockClear();
    await user.keyboard("{Escape}");
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    expect(onOuterKey).not.toHaveBeenCalled();
  });

  it("Escape on an empty field leaves it", async () => {
    const user = userEvent.setup();
    render(<Search />);
    const box = screen.getByRole("searchbox");
    await user.click(box);
    await user.keyboard("{Escape}");
    expect(box).not.toHaveFocus();
  });

  it("takes its name from the Field around it", () => {
    render(
      <Field label="Find a member">
        <SearchField value="" onChange={() => {}} />
      </Field>,
    );
    expect(
      screen.getByRole("searchbox", { name: "Find a member" }),
    ).toBeInTheDocument();
  });
});
