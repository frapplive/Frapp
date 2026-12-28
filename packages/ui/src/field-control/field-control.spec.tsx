import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { ReactElement } from "react";
import { StyleSheet, TextInput } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { AddLine } from "../add-line/add-line.phone";
import { draw } from "../../testing/parts";
import { codeBoxesLook } from "../code-boxes/code-boxes.look";
import { fieldLook } from "../field/field.look";
import { SearchField, TextArea, TextField } from "../field/field.phone";
import type { Style } from "../look/look";
import { numberFieldLook } from "../number-field/number-field.look";
import { TypeRow } from "../form-row/form-row.phone";
import { NumberField } from "../number-field/number-field.phone";
import { PaperField } from "../paper-field/paper-field.phone";
import { toFieldLook } from "../to-field/to-field.look";
import { ToField } from "../to-field/to-field.phone";
import { FILLED } from "./filled";

vi.mock("react-native", async (real) => {
  const native = await real<{ Platform: object }>();
  const Platform = { ...native.Platform, OS: "ios" };
  return { ...native, Platform, TextInput: "TextInput" };
});

const FILLED_PARTS: Record<string, Style> = {
  "a line": fieldLook.parts.line.base,
  "several lines": fieldLook.parts.area.base,
  "a search": fieldLook.parts.search.base,
  "a number": numberFieldLook.parts.box.base,
  "a To line": toFieldLook.parts.frame.base,
  "a digit of a code": codeBoxesLook.parts.box.base,
};

// Paul, 2026-12-22: round and filled, on web and the phone.
it.each(Object.entries(FILLED_PARTS))(
  "%s is filled, round at every corner, with no line of its own at rest",
  (_, style) => {
    expect(style).toMatchObject(FILLED);
    expect(style.borderColor).toBe("clear");
    expect(style.borderRadius).toBeDefined();
    const sides = /^border(Top|Bottom|Left|Right)/;
    expect(Object.keys(style).filter((key) => sides.test(key))).toEqual([]);
  },
);

/**
 * An iPhone sets a field's words at the foot of a line taller than the
 * face's own (#8297), so one line takes no line height, and several lines
 * move the room over them under them.
 */
describe("typed words sit in the middle of their field on an iPhone", () => {
  const onChange = vi.fn();
  const at = { testID: "name" };
  const paper = { label: "Name", value: "", onChange, at, role: "title" };
  const FIELDS: Record<string, { one?: ReactElement; several?: ReactElement }> =
    {
      "add-line.phone.tsx": {
        one: <AddLine label="Add an item" placeholder="" onAdd={() => true} />,
      },
      "field.phone.tsx": { one: <TextField />, several: <TextArea /> },
      "form-row.phone.tsx": {
        one: <TypeRow title="Major" value="" onChange={onChange} />,
        several: <TypeRow title="About" value="" onChange={onChange} long />,
      },
      "number-field.phone.tsx": {
        one: <NumberField value="3" onChange={onChange} />,
      },
      "paper-field.phone.tsx": {
        several: <PaperField {...paper} role="title" />,
      },
      "to-field.phone.tsx": {
        one: (
          <ToField
            label="To"
            value=""
            inputLabel="People"
            chips={[]}
            onBackspaceEmpty={onChange}
          />
        ),
      },
    };
  const SEARCH = <SearchField value="" onChange={onChange} />;
  const styleOf = (field: ReactElement) =>
    StyleSheet.flatten(
      draw(() => field, {}).findByType(TextInput).props.style,
    ) as Record<string, number>;

  const src = join(import.meta.dirname, "..");
  /** Drawn only inside the bar, so what they are set in is read, not drawn. */
  const IN_THE_BAR = ["bar-middle", "bar-panel"];

  it("is asked of every field there is", () => {
    const drawing = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".phone.tsx"))
      .filter((file) =>
        /<TextInput\s/.test(readFileSync(join(src, file), "utf8")),
      )
      .map((file) => basename(file));
    expect(drawing.sort()).toEqual(
      // The see-through field over a code's boxes draws no words.
      [
        "code-boxes.phone.tsx",
        ...IN_THE_BAR.map((name) => `${name}.phone.tsx`),
        ...Object.keys(FIELDS),
      ].sort(),
    );
  });

  it.each(IN_THE_BAR)("%s, one line set as a field's is", (name) => {
    expect(readFileSync(join(src, name, `${name}.phone.tsx`), "utf8")).toMatch(
      /input: \{[^}]*\.\.\.entryText\(/,
    );
  });

  it.each([
    ...Object.entries(FIELDS).flatMap(([file, { one }]) =>
      one ? [[file, one] as const] : [],
    ),
    ["a search", SEARCH] as const,
  ])("%s, on one line", (_, field) => {
    const style = styleOf(field);
    expect(style.fontSize).toBeGreaterThan(0);
    expect(style).not.toHaveProperty("lineHeight");
    expect(style.paddingVertical).toBe(0);
  });

  it.each(
    Object.entries(FIELDS).flatMap(([file, { several }]) =>
      several ? [[file, several] as const] : [],
    ),
  )("%s, on several lines", (_, field) => {
    const { paddingTop, paddingBottom, top = 0 } = styleOf(field);
    // Moved up, by less room over the words than under them or as a whole.
    expect(paddingTop! - paddingBottom! + top).toBeLessThan(0);
  });
});
