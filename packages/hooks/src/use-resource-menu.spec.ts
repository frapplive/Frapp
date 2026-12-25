import { describe, expect, it } from "vitest";
import type { ResourceMenuRow } from "./resource-menu";
import { resourceMenuEntries } from "./use-resource-menu";

describe("resourceMenuEntries", () => {
  it("draws each row, a line between groups, and acts on the row picked", () => {
    const rows: ResourceMenuRow[] = [
      { action: "open", label: "Open" },
      { action: "download", label: "Download" },
      { action: "rename", label: "Rename" },
      { action: "pin", label: "Pin for the chapter" },
      { action: "delete", label: "Delete", destructive: true },
    ];
    const acted: string[] = [];
    const entries = resourceMenuEntries(
      rows,
      (action) => acted.push(action),
      (row, onSelect) => ({ label: row.label, onSelect }),
    );
    expect(
      entries.map((entry) => (entry === "separator" ? "—" : entry.label)),
    ).toEqual([
      "Open",
      "Download",
      "—",
      "Rename",
      "—",
      "Pin for the chapter",
      "—",
      "Delete",
    ]);
    const rename = entries.find(
      (entry) => entry !== "separator" && entry.label === "Rename",
    );
    if (rename === undefined || rename === "separator")
      throw new Error("No Rename");
    rename.onSelect();
    expect(acted).toEqual(["rename"]);
  });
});
