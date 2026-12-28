import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { compareTableLook } from "./compare-table.look";
import { compareCellDrawn } from "./compare-table.model";
import { CompareTable as PhoneTable } from "./compare-table.phone";
import { compareTableStates } from "./compare-table.states";
import { CompareTable as WebTable } from "./compare-table.web";

const state = compareTableStates["one of each"]!;
const web = draw(WebTable, state);
const phone = draw(PhoneTable, state);

describe("two records side by side", () => {
  it("draws every word the same on both", () => {
    const { onWeb, onPhone } = drawnAlike(compareTableLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    // Web says "not kept" in a hidden run of words, the phone in a label.
    expect(said(web).replaceAll(", not kept", "")).toBe(
      said(phone).replaceAll("\u200b", ""),
    );
  });

  it("is a table with its heads on web", () => {
    const scopes = web.findAllByType("th").map(({ props }) => props.scope);
    expect(scopes).toEqual(["col", "col", "row", "row", "row", "row", "row"]);
    expect(web.findAllByType("td")).toHaveLength(1 + 10);
  });

  it("scrolls the rows under the two names on the phone", () => {
    const rows = phone.findAllByProps({ testID: "compare-rows" })[0]!;
    expect(said(rows)).not.toContain("Signed up Sep 2");
    expect(said(rows)).toContain("Stage");
  });

  it("says which one merging drops", () => {
    expect(said(web)).toContain("New, not kept");
    expect(
      phone.findAllByProps({ accessibilityLabel: "New, not kept" }).length,
    ).toBeGreaterThan(0);
  });

  it("never says that nothing is not kept", () => {
    expect(said(web)).not.toContain("None, not kept");
    const labels = phone
      .findAll(({ props }) => !!props.accessibilityLabel)
      .map(({ props }) => String(props.accessibilityLabel));
    expect(labels.filter((label) => label.includes("null"))).toEqual([]);
  });

  it("may break an address after its @, crossed out or not", () => {
    expect(compareCellDrawn({ text: "a@b.edu", kept: true }).pieces).toEqual([
      "a@",
      "b.edu",
    ]);
    expect(web.findAllByType("wbr")).toHaveLength(2);
  });
});

it("asks the caller for a member's picture", () => {
  const asked: string[] = [];
  const faceOf = (member: { id: string; name: string }) => {
    asked.push(member.id);
    return { name: member.name, src: "https://example.com/finn.jpg" };
  };
  draw(WebTable, { ...state, faceOf });
  draw(PhoneTable, { ...state, faceOf });
  expect(asked).toEqual(["finn", "finn"]);
});
