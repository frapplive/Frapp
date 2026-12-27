import { describe, expect, it, vi } from "vitest";
import type { StageDraft } from "./rush-stage-drafts";
import {
  stageListEdits,
  stagePlaces,
  stageRows,
  typedAdder,
} from "./recruitment-lists-model";

const stage = (rowKey: string, category: StageDraft["category"]) => ({
  rowKey,
  label: rowKey,
  category,
  hidden: false,
});

const drafts = [
  stage("a", "new"),
  stage("b", "new"),
  stage("x", "closed"),
  stage("m", "met"),
  stage("c", "new"),
] satisfies StageDraft[];

describe("stageListEdits", () => {
  const moved = (from: number, to: number) => {
    const change = vi.fn();
    const said = stageListEdits(drafts, change).move(from, to);
    const sent = change.mock.calls[0]?.[0] as StageDraft[] | undefined;
    return { said, order: sent?.map((draft) => draft.rowKey) ?? null };
  };

  it("moves a stage among the ones of its kind", () => {
    expect(moved(2, 0)).toEqual({
      said: "c, 1 of 5",
      order: ["c", "a", "b", "m", "x"],
    });
  });

  it("stops one dropped past its kind beside the nearest of them", () => {
    expect(moved(0, 4)).toEqual({
      said: "a, 3 of 5",
      order: ["b", "c", "a", "m", "x"],
    });
  });

  it("changes nothing for one that is alone in its kind", () => {
    expect(moved(3, 0)).toEqual({ said: "m, 4 of 5", order: null });
    expect(moved(9, 0)).toEqual({ said: "", order: null });
  });

  it("adds a stage after the ones of its kind", () => {
    const change = vi.fn();
    stageListEdits(drafts, change).add("met", " Final cut ");
    const next = change.mock.calls[0]![0] as StageDraft[];
    expect(next.at(-1)).toMatchObject({
      label: "Final cut",
      category: "met",
      hidden: false,
    });
    expect(stageRows(next).map(({ row }) => row.title)).toEqual([
      "a",
      "b",
      "c",
      "m",
      "Final cut",
      "x",
    ]);
  });
});

describe("stageRows", () => {
  it("draws them in the board's order, each in its kind's color", () => {
    expect(
      stageRows(drafts).map(({ row, colour }) => [row.key, colour]),
    ).toEqual([
      ["a", "plain"],
      ["b", "plain"],
      ["c", "plain"],
      ["m", "teal"],
      ["x", "plain"],
    ]);
  });

  it("offers only the moves a stage can make", () => {
    const rows = stageRows(drafts).map(({ row }) => row);
    expect(rows.map((row) => row.fixed)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(rows[0]!.steps).toEqual({ up: false, down: true });
    expect(rows[2]!.steps).toEqual({ up: true, down: false });
  });
});

it("offers the last stage of each kind to go after", () => {
  expect(stagePlaces(drafts)).toEqual([
    { value: "new", label: "c" },
    // A kind with none goes by its own name.
    { value: "contacted", label: "Contacted" },
    { value: "met", label: "m" },
    { value: "engaged", label: "Engaged" },
    { value: "bid_ready", label: "Bid ready" },
    { value: "closed", label: "x" },
  ]);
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
