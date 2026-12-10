import { describe, expect, it, vi } from "vitest";
import type { StageDraft } from "./rush-stage-drafts";
import { stageListEdits, typedAdder } from "./recruitment-lists-model";

const stage = (rowKey: string, category: StageDraft["category"]) => ({
  rowKey,
  label: rowKey,
  category,
  hidden: false,
});

describe("stageListEdits", () => {
  const drafts = [
    stage("a", "new"),
    stage("b", "new"),
    stage("x", "closed"),
    stage("c", "new"),
  ] satisfies StageDraft[];

  it("moves a stage within its category, after the others", () => {
    const change = vi.fn();
    stageListEdits(drafts, change).move("new", 2, 0);
    expect(change.mock.calls[0]![0].map((d: StageDraft) => d.rowKey)).toEqual([
      "x",
      "c",
      "a",
      "b",
    ]);
  });

  it("adds a typed stage at the foot, and nothing for blank", () => {
    const change = vi.fn();
    const edits = stageListEdits(drafts, change);
    expect(edits.add("closed", "   ")).toBe(false);
    expect(change).not.toHaveBeenCalled();
    expect(edits.add("closed", " Final cut ")).toBe(true);
    expect(change.mock.calls[0]![0].at(-1)).toMatchObject({
      label: "Final cut",
      category: "closed",
      hidden: false,
    });
  });
});

describe("typedAdder", () => {
  it("keeps a blank line and sends what was typed", () => {
    const add = vi.fn(async () => true);
    const onAdd = typedAdder(add);
    expect(onAdd("  ")).toBe(false);
    expect(onAdd(" Legacy ")).toBe(true);
    expect(add).toHaveBeenCalledWith(" Legacy ");
  });
});
