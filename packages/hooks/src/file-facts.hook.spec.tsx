import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFileFacts } from "./file-facts";
import { documentRow } from "./resources-fixtures";
import { buildResourceIndex } from "./resources-browse";

/** When a file says who can see it, and when it is still waiting to. */

const ANSWERED = { data: undefined, error: null, isPending: false };
const reads = vi.hoisted(() => ({
  access: {} as object,
  event: {} as object,
  asked: vi.fn(),
}));
vi.mock("./use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDocumentAccessOptions: (options: { enabled: boolean }) => {
    reads.asked(options.enabled);
    return reads.access;
  },
}));
vi.mock("./use-events", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEvent: () => reads.event,
}));
vi.mock("./event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWhoChoices: () => ({
    loading: false,
    choices: [{ kind: "role", id: "treasurer", name: "Treasurer" }],
    nameOf: () => "",
  }),
  useWhoLooks: () => () => ({}),
}));

const LOADING = { ...ANSWERED, isPending: true, isLoading: true };
const readersOf = (over: Parameters<typeof documentRow>[1]) => {
  const doc = documentRow("Budget", over);
  const index = buildResourceIndex<never, typeof doc>([], [doc]);
  return renderHook(() => useFileFacts(doc, index)).result.current.readers?.map(
    (one) => one.name,
  );
};

beforeEach(() => {
  reads.access = ANSWERED;
  reads.event = ANSWERED;
  reads.asked.mockReset();
});

describe("who can see a file", () => {
  it("doesn't wait for the picker's list while something else reads it", () => {
    reads.access = LOADING;
    expect(readersOf({ who_can_see: ["role:treasurer"] })).toEqual([
      "Treasurer",
    ]);
    expect(reads.asked).toHaveBeenLastCalledWith(false);
  });

  it("waits for it to name a class, a read held back by a lost connection too", () => {
    reads.access = LOADING;
    expect(readersOf({ who_can_see: ["group:class:2027"] })).toBeUndefined();
    reads.access = { ...LOADING, isLoading: false };
    expect(readersOf({ who_can_see: ["group:class:2027"] })).toBeUndefined();
    reads.access = {
      ...ANSWERED,
      data: { options: [{ entry: "group:class:2027", name: "Class of 2027" }] },
    };
    expect(readersOf({ who_can_see: ["group:class:2027"] })).toEqual([
      "Class of 2027",
    ]);
  });

  it("says Limited for an event they can't see, and not for one that didn't load", () => {
    reads.event = { ...ANSWERED, error: { statusCode: 403 } };
    expect(readersOf({ event_id: "e1" })).toEqual(["Limited"]);
    reads.event = { ...ANSWERED, error: new TypeError("Failed to fetch") };
    expect(readersOf({ event_id: "e1" })).toBeUndefined();
  });
});
