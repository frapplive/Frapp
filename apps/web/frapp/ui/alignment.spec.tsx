import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Button } from "./button";
import { Field, SearchField, TextArea, TextField } from "./field";
import { Picker } from "./picker";
import { Row } from "./row";
import { SectionHeader } from "./section-header";
import { Choice, Tabs, ViewSwitch } from "./segments";
import { EmptyLine } from "./states";

/**
 * One left edge, one inset inside a box, and one height per size (Paul,
 * 2026-12-03, #6706; `frapp-ui.md` § Edges and heights). The components
 * hold the rule, so a screen composed from them is aligned without setting
 * anything itself. Web's twin of the phone's `alignment.spec.tsx`.
 */
const ANSWERS = [
  { value: "here", label: "Here" },
  { value: "late", label: "Late" },
] as const;

const classes = (element: Element) => [...element.classList];
/** The spacing classes an element sets on its left: `px-*` and `pl-*`. */
const leftInsets = (element: Element) =>
  classes(element).filter((name) => /^fr:p[xl]-/.test(name));

describe("one left edge", () => {
  it("a section's heading has no inset of its own: it starts on the pane's edge", () => {
    render(<SectionHeader title="People" />);
    const heading = screen.getByRole("heading", { name: "People" });
    expect(leftInsets(heading.parentElement!)).toEqual([]);
  });
});

describe("one inset inside a box", () => {
  it("what is typed starts at it in a field of either size and in a text area", () => {
    render(
      <>
        <Field label="Name">
          <TextField />
        </Field>
        <Field label="Folder">
          <TextField size="small" />
        </Field>
        <Field label="Bio">
          <TextArea />
        </Field>
      </>,
    );
    for (const name of ["Name", "Folder", "Bio"]) {
      expect(leftInsets(screen.getByLabelText(name))).toEqual([
        "fr:px-control-inset",
      ]);
    }
  });

  it("a search box's symbol starts at it at either size", () => {
    render(
      <>
        <SearchField label="Find a name" value="" onChange={() => {}} />
        <SearchField
          label="Find a role"
          value=""
          onChange={() => {}}
          size="small"
        />
      </>,
    );
    for (const name of ["Find a name", "Find a role"]) {
      const box = screen.getByLabelText(name).parentElement!;
      expect(classes(box)).toContain("fr:pl-control-inset");
    }
  });

  it("a picker's value starts at it", () => {
    render(
      <Picker
        label="Sort by"
        value="name"
        onChange={() => {}}
        options={[{ value: "name", label: "Name" }]}
      />,
    );
    expect(classes(screen.getByRole("button", { name: "Sort by, Name" }))).toContain(
      "fr:pl-control-inset",
    );
  });

  it("a row's words start at it, and so does the line that stands in for rows", () => {
    render(
      <>
        <Row title="Maya Kim" />
        <EmptyLine>No one yet</EmptyLine>
      </>,
    );
    expect(leftInsets(screen.getByRole("listitem"))).toEqual([
      "fr:px-control-inset",
    ]);
    expect(leftInsets(screen.getByText("No one yet"))).toEqual([
      "fr:px-control-inset",
    ]);
  });
});

describe("one height per size", () => {
  it("tabs across a page are a base switch too: the list carries the height its tabs fill", () => {
    render(
      <Tabs
        label="Maya Kim"
        value="about"
        onChange={() => {}}
        tabs={[
          { value: "about", label: "About", content: null },
          { value: "points", label: "Points", content: null },
        ]}
      />,
    );
    expect(classes(screen.getByRole("tablist"))).toContain("fr:h-control");
    for (const tab of screen.getAllByRole("tab")) {
      expect(classes(tab).filter((name) => name.startsWith("fr:h-"))).toEqual(
        ["fr:h-full"],
      );
    }
  });

  it("a picker's search line starts what is typed at the one inset", async () => {
    render(
      <Picker
        label="Role"
        value="r0"
        onChange={() => {}}
        options={Array.from({ length: 9 }, (_, index) => ({
          value: `r${index}`,
          label: `Role ${index}`,
        }))}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Role, Role 0" }));
    expect(leftInsets(screen.getByRole("combobox"))).toEqual([
      "fr:px-control-inset",
    ]);
  });

  it("a switch's track is as tall as the button of its size, and its segments fill it", () => {
    render(
      <>
        <Button>Save</Button>
        <ViewSwitch
          label="Calendar views"
          views={ANSWERS}
          value="here"
          onChange={() => {}}
        />
        <Button size="small">Cancel</Button>
        <Choice
          label="Attendance"
          options={ANSWERS}
          value="here"
          onChange={() => {}}
          size="small"
        />
      </>,
    );
    expect(classes(screen.getByRole("button", { name: "Save" }))).toContain(
      "fr:h-control",
    );
    expect(classes(screen.getByRole("tablist"))).toContain("fr:h-control");
    expect(classes(screen.getByRole("button", { name: "Cancel" }))).toContain(
      "fr:h-control-small",
    );
    expect(classes(screen.getByRole("radiogroup"))).toContain(
      "fr:h-control-small",
    );
    for (const segment of [
      ...screen.getAllByRole("tab"),
      ...screen.getAllByRole("radio"),
    ]) {
      expect(
        classes(segment).filter((name) => name.startsWith("fr:h-")),
      ).toEqual(["fr:h-full"]);
    }
  });
});
