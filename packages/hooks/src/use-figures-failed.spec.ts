/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFiguresFailed } from "./use-figures-failed";

const WORDS = { point: "merit", points: "merits" };
const read = (over: object = {}) => ({
  data: undefined as unknown,
  error: null as Error | null,
  errorUpdateCount: 0,
  isFetching: false,
  refetch: vi.fn(),
  ...over,
});
const lost = (over: object = {}) =>
  read({ error: new Error("no"), errorUpdateCount: 1, ...over });
type Reads = Parameters<typeof useFiguresFailed>[0];
const said = (points: object, standing: object) =>
  renderHook(() =>
    useFiguresFailed({ points, standing } as unknown as Reads, WORDS),
  ).result.current;

/** Which of the numbers under your name say they didn't load. */
describe("useFiguresFailed", () => {
  it("says nothing of a number that came, is on its way, or is off", () => {
    expect(said(read({ data: {} }), read())).toBeNull();
    // Read before, so there is still a number to show.
    expect(said(lost({ data: {} }), read())).toBeNull();
  });

  it("names only what didn't load, in the chapter's word", () => {
    expect(said(lost(), read({ data: {} }))?.title).toBe(
      "Your merits didn't load",
    );
    expect(said(read({ data: {} }), lost())?.title).toBe(
      "Your hours didn't load",
    );
    expect(said(lost(), lost())?.title).toBe(
      "Your merits and hours didn't load",
    );
  });

  it("asks again for what failed alone, and is busy while it does", () => {
    const points = read({ data: {} });
    const standing = lost({ isFetching: true });
    const failed = said(points, standing);
    expect(failed?.retrying).toBe(true);
    failed?.onRetry();
    expect(standing.refetch).toHaveBeenCalledTimes(1);
    expect(points.refetch).not.toHaveBeenCalled();
  });
});
