import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { buttonHeightToken } from "@/tests/button-height";
import type { ControlSize } from "@repo/ui/control-size";
import { DateField } from "./date-field";
import { Field, SearchField, TextArea, TextField } from "./field";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "./menu";
import { Picker } from "./picker";
import { Row } from "./row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Choice, Tabs, ViewSwitch } from "./segments";
import { EmptyLine } from "./states";
import { TimeField } from "./time-field";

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
          <TextField size="base" />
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
          size="base"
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
    expect(
      classes(screen.getByRole("button", { name: "Sort by, Name" })),
    ).toContain("fr:pl-control-inset");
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
      expect(classes(tab).filter((name) => name.startsWith("fr:h-"))).toEqual([
        "fr:h-full",
      ]);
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
        <Button label="Save" />
        <ViewSwitch
          label="Calendar views"
          views={ANSWERS}
          value="here"
          onChange={() => {}}
        />
        <Button label="Cancel" size="small" />
        <Choice
          label="Attendance"
          options={ANSWERS}
          value="here"
          onChange={() => {}}
          size="small"
        />
      </>,
    );
    expect(heightToken(screen.getByRole("button", { name: "Save" }))).toEqual([
      "control",
    ]);
    expect(classes(screen.getByRole("tablist"))).toContain("fr:h-control");
    expect(heightToken(screen.getByRole("button", { name: "Cancel" }))).toEqual(
      ["control-small"],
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

/**
 * One size vocabulary (#6825): the same word is the same height in every
 * component that takes it, and each component's default is the height it
 * drew before the words were made one. The table is `frapp-ui.md` § Edges
 * and heights; the phone's `alignment.spec.tsx` pins the same one.
 */
const HEIGHT_TOKEN: Record<ControlSize, string> = {
  chip: "chip",
  small: "control-small",
  base: "control",
  large: "control-large",
};

/** The height token an element is drawn at, from its `h-*` or `size-*` class. */
const heightToken = (element: Element) => {
  const button = buttonHeightToken(element);
  if (button) return [button];
  return classes(element)
    .map((name) => /^fr:(?:h|size)-((?:control|chip)[a-z-]*)$/.exec(name)?.[1])
    .filter(Boolean);
};

const OPTIONS = [{ value: "name", label: "Name" }];
const ENTRIES: MenuEntry[] = [
  { label: "Rename", icon: null, onSelect: () => {} },
];

/** Every sized control at one word, each found by its own name. */
function AtSize({ size }: { size: ControlSize }) {
  switch (size) {
    case "chip":
      return (
        <>
          <Picker
            label="Picker"
            value="name"
            onChange={() => {}}
            options={OPTIONS}
            size="chip"
          />
          <DateField
            label="Date"
            value={null}
            onChange={() => {}}
            size="chip"
          />
          <TimeField
            label="Time"
            value={null}
            onChange={() => {}}
            size="chip"
          />
        </>
      );
    case "small":
      return (
        <>
          <Button label="Button" size="small" />
          <IconButton label="Icon" size="small" />
          <MoreMenu label="More" entries={ENTRIES} size="small" />
          <ViewSwitch
            label="Views"
            views={ANSWERS}
            value="here"
            onChange={() => {}}
            size="small"
          />
          <Choice
            label="Choice"
            options={ANSWERS}
            value="here"
            onChange={() => {}}
            size="small"
          />
          <Picker
            label="Picker"
            value="name"
            onChange={() => {}}
            options={OPTIONS}
            size="small"
          />
          <DateField
            label="Date"
            value={null}
            onChange={() => {}}
            size="small"
          />
          <TimeField
            label="Time"
            value={null}
            onChange={() => {}}
            size="small"
          />
          <TextField aria-label="Text" size="small" />
        </>
      );
    case "base":
      return (
        <>
          <Button label="Button" size="base" />
          <IconButton label="Icon" size="base" />
          <MoreMenu label="More" entries={ENTRIES} size="base" />
          <Choice
            label="Choice"
            options={ANSWERS}
            value="here"
            onChange={() => {}}
            size="base"
          />
          <ViewSwitch
            label="Views"
            views={ANSWERS}
            value="here"
            onChange={() => {}}
            size="base"
          />
          <TextField aria-label="Text" size="base" />
          <SearchField
            label="Search"
            value=""
            onChange={() => {}}
            size="base"
          />
        </>
      );
    case "large":
      return (
        <>
          <Button label="Button" size="large" />
          <IconButton label="Icon" size="large" />
          <TextField aria-label="Text" size="large" />
          <SearchField
            label="Search"
            value=""
            onChange={() => {}}
            size="large"
          />
        </>
      );
  }
}

/** The element each control draws its height on, wherever it was rendered. */
function drawn() {
  const found: Element[] = [];
  const add = (element: Element | null) => {
    if (element) found.push(element);
  };
  add(screen.queryByRole("button", { name: "Button" }));
  add(screen.queryByRole("button", { name: "Icon" }));
  add(screen.queryByRole("button", { name: "More" }));
  add(screen.queryByRole("radiogroup", { name: "Choice" }));
  add(screen.queryByRole("tablist", { name: "Views" }));
  add(screen.queryByRole("button", { name: "Picker, Name" }));
  add(screen.queryByRole("button", { name: /^Date,/ }));
  add(screen.queryByRole("button", { name: /^Time,/ }));
  add(screen.queryByRole("textbox", { name: "Text" }));
  add(screen.queryByLabelText("Search")?.parentElement ?? null);
  return found;
}

describe("one size vocabulary", () => {
  it.each(["chip", "small", "base", "large"] as const)(
    "`%s` is one height in every component that takes it",
    (size) => {
      render(<AtSize size={size} />);
      const controls = drawn();
      expect(controls).toHaveLength(
        { chip: 3, small: 9, base: 7, large: 4 }[size],
      );
      for (const control of controls) {
        expect(heightToken(control)).toEqual([HEIGHT_TOKEN[size]]);
      }
    },
  );

  it("each component's default is the height it drew before the words were one", () => {
    render(
      <>
        <Button label="Button" />
        <IconButton label="Icon" />
        <MoreMenu label="More" entries={ENTRIES} />
        <Choice
          label="Choice"
          options={ANSWERS}
          value="here"
          onChange={() => {}}
        />
        <ViewSwitch
          label="Views"
          views={ANSWERS}
          value="here"
          onChange={() => {}}
        />
        <Picker
          label="Picker"
          value="name"
          onChange={() => {}}
          options={OPTIONS}
        />
        <DateField label="Date" value={null} onChange={() => {}} />
        <TimeField label="Time" value={null} onChange={() => {}} />
        <TextField aria-label="Text" />
        <SearchField label="Search" value="" onChange={() => {}} />
      </>,
    );
    const at = (element: Element | null) => heightToken(element!);
    expect(at(screen.getByRole("button", { name: "Button" }))).toEqual([
      "control",
    ]);
    expect(at(screen.getByRole("button", { name: "Icon" }))).toEqual([
      "control",
    ]);
    expect(at(screen.getByRole("button", { name: "More" }))).toEqual([
      "control",
    ]);
    expect(at(screen.getByRole("radiogroup", { name: "Choice" }))).toEqual([
      "control-small",
    ]);
    expect(at(screen.getByRole("tablist", { name: "Views" }))).toEqual([
      "control",
    ]);
    expect(at(screen.getByRole("button", { name: "Picker, Name" }))).toEqual([
      "control-small",
    ]);
    expect(at(screen.getByRole("button", { name: /^Date,/ }))).toEqual([
      "control-small",
    ]);
    expect(at(screen.getByRole("button", { name: /^Time,/ }))).toEqual([
      "control-small",
    ]);
    expect(at(screen.getByRole("textbox", { name: "Text" }))).toEqual([
      "control-large",
    ]);
    expect(at(screen.getByLabelText("Search").parentElement)).toEqual([
      "control-large",
    ]);
  });

  it("a search box's clear button is drawn by the box's word", () => {
    render(
      <>
        <SearchField
          label="Dialog"
          value="maya"
          onChange={() => {}}
          size="base"
        />
        <SearchField label="Pane" value="maya" onChange={() => {}} />
      </>,
    );
    const [inDialog, onPane] = screen.getAllByRole("button", {
      name: CONTROL_WORDS.clearSearch,
    });
    expect(classes(inDialog!)).toContain("fr:size-7");
    expect(classes(onPane!)).toContain("fr:size-control-small");
  });
});
