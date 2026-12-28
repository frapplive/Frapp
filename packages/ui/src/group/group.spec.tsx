import { readFileSync } from "node:fs";
import { join } from "node:path";
import { color } from "@repo/theme/phone";
import { Text } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { groupLook } from "./group.look";
import { Group as PhoneGroup, GroupNote } from "./group.phone";
import { groupStates } from "./group.states";
import { Group as WebGroup } from "./group.web";

const Web = ({ rows }: { rows: string[] }) => (
  <WebGroup>
    {rows.map((row) => (
      <p key={row}>{row}</p>
    ))}
  </WebGroup>
);
const Phone = ({
  rows,
  look,
}: {
  rows: string[];
  look?: "bare" | "ground";
}) => (
  <PhoneGroup look={look}>
    {rows.map((row) => (
      <Text key={row}>{row}</Text>
    ))}
  </PhoneGroup>
);

describe.each(Object.entries(groupStates))("%s", (_, { rows, draws }) => {
  it("draws its surface on both, and its rows", () => {
    const web = draw(Web, { rows });
    const phone = draw(Phone, { rows });
    expect(partsOnWeb(groupLook, web)).toEqual(draws);
    expect(
      partsOnPhone(groupLook, phone).filter((part) => part !== "rule"),
    ).toEqual(draws);
    expect(words(web)).toEqual(rows);
    expect(words(phone)).toEqual(rows);
  });

  it("rules its rows apart on the phone, and not without a surface", () => {
    const rules = (look?: "bare" | "ground") =>
      partsOnPhone(groupLook, draw(Phone, { rows, look })).filter(
        (part) => part === "rule",
      ).length;
    expect(rules()).toBe(Math.max(rows.length - 1, 0));
    expect(rules("bare")).toBe(0);
    expect(rules("ground")).toBe(0);
  });
});

// A pane's body is a flex column that scrolls, and a group clips its rows to
// round its corners: a group that shrank was cut to the pane's height with
// nothing left to scroll (the Directory).
it("never shrinks in a pane's scrolling column", () => {
  const css = readFileSync(join(__dirname, "group.css"), "utf8");
  expect(css.slice(css.indexOf(".ui-group-group {"))).toMatch(
    /^[^}]*flex-shrink: 0;/,
  );
});

it("draws nothing on the phone with no rows, whose edges would be a line", () => {
  expect(partsOnPhone(groupLook, draw(Phone, { rows: [] }))).toEqual([]);
});

it("says what failed in red, at once", () => {
  const Note = () => (
    <GroupNote tone="bad" alert>
      No signal
    </GroupNote>
  );
  const note = draw(Note, {});
  expect(styleOnPhone(groupLook, note, "note").color).toBe(color.bad);
  expect(note.findByType(Text).props.accessibilityRole).toBe("alert");
});
