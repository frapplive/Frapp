// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  forgetCreateDrafts,
  keepCreateDraft,
  keptCreateDraft,
  useKeptCreateKinds,
} from "./create-drafts";
import { dropAllKeptDrafts } from "./kept-drafts";

afterEach(() => forgetCreateDrafts());

describe("the chat plus's create drafts (#7092)", () => {
  it("go with every other kept draft at sign-out, and their Draft marks with them", () => {
    keepCreateDraft("u1", "c1", "poll", { question: "Rides?" });
    const { result } = renderHook(() => useKeptCreateKinds("u1", "c1"));
    expect([...result.current]).toEqual(["poll"]);

    act(() => dropAllKeptDrafts());

    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
    expect(result.current.size).toBe(0);
  });

  it("keep one member's draft from another's", () => {
    keepCreateDraft("u1", "c1", "task", { title: "Chairs" });
    expect(keptCreateDraft("u2", "c1", "task")).toBeUndefined();
    expect(keptCreateDraft("u1", "c1", "task")).toEqual({ title: "Chairs" });
  });
});
