import { describe, expect, it, vi } from "vitest";
import type { StageDraft } from "./rush-stage-drafts";
import {
  stageListEdits,
  stagePlaces,
  stageRows,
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
    const stopped = vi.fn();
    const said = stageListEdits(drafts, change, stopped).move(from, to);
    const sent = change.mock.calls[0]?.[0] as StageDraft[] | undefined;
    return {
      said,
      order: sent?.map((draft) => draft.rowKey) ?? null,
      why: stopped.mock.calls.map(([line]) => line),
    };
  };

  it("moves a stage among the ones of its kind", () => {
    expect(moved(2, 0)).toEqual({
      said: "c, 1 of 5",
      order: ["c", "a", "b", "m", "x"],
      why: [],
    });
  });

  it("stops one dropped past its kind beside the nearest of them", () => {
    expect(moved(0, 4)).toEqual({
      said: "a, 3 of 5",
      order: ["b", "c", "a", "m", "x"],
      why: ["Moves only among New stages"],
    });
  });

  it("changes nothing for one that is alone in its kind", () => {
    expect(moved(3, 0)).toEqual({
      said: "m, 4 of 5",
      order: null,
      why: ["Moves only among Met stages"],
    });
    expect(moved(9, 0)).toEqual({ said: "", order: null, why: [] });
  });

  it("adds a stage after the ones of its kind", () => {
    const change = vi.fn();
    stageListEdits(drafts, change, vi.fn()).add("met", " Final cut ");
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

it("says a stage's kind under a name of its own, and that it's hidden", () => {
  const meta = (draft: Partial<StageDraft>) =>
    stageRows([{ ...stage("a", "closed"), ...draft }])[0]!.row.meta;
  expect(meta({ label: "Closed" })).toBeUndefined();
  expect(meta({ label: "closed", hidden: true })).toBe("Hidden");
  expect(meta({ label: "Not joining" })).toBe("Closed");
  expect(meta({ label: "Not joining", hidden: true })).toBe("Closed · Hidden");
});

it("offers the last stage of each kind to go after, with its kind", () => {
  expect(stagePlaces(drafts)).toEqual([
    { value: "new", label: "c", detail: "New" },
    // A kind with none goes by its own name.
    { value: "contacted", label: "Contacted" },
    { value: "met", label: "m", detail: "Met" },
    { value: "engaged", label: "Engaged" },
    { value: "bid_ready", label: "Bid ready" },
    { value: "closed", label: "x", detail: "Closed" },
  ]);
});
