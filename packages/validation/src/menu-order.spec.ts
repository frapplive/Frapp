import { describe, expect, it } from "vitest";
import { menuOrder } from "./menu-order";

type Row = { label: string; danger?: boolean };
const row = (label: string, danger = false): Row => ({ label, danger });
const names = (entries: readonly (Row | "separator")[]) =>
  entries.map((each) => (each === "separator" ? "line" : each.label));

describe("menuOrder", () => {
  it("puts destructive rows last under a line, whatever order they came in", () => {
    expect(
      names(menuOrder([row("delete", true), row("reply"), row("copy")])),
    ).toEqual(["reply", "copy", "line", "delete"]);
  });

  it("keeps the given order of the other rows and of the destructive ones", () => {
    expect(
      names(
        menuOrder([
          row("leave", true),
          row("rename"),
          "separator",
          row("delete", true),
          row("report"),
        ]),
      ),
    ).toEqual(["rename", "line", "report", "line", "leave", "delete"]);
  });

  it("draws no line that divides nothing", () => {
    expect(
      names(
        menuOrder([
          "separator",
          row("reply"),
          "separator",
          "separator",
          row("report"),
          "separator",
        ]),
      ),
    ).toEqual(["reply", "line", "report"]);
    expect(names(menuOrder([row("delete", true)]))).toEqual(["delete"]);
    expect(
      names(menuOrder([row("copy"), "separator", row("delete", true)])),
    ).toEqual(["copy", "line", "delete"]);
    expect(menuOrder([])).toEqual([]);
  });
});
