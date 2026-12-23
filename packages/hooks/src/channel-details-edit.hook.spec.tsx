/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useChannelAccessFinder } from "./channel-details-edit";
import { createHookWrapper } from "./test-utils";

/**
 * The finder over who can see or post heads a chapter's classes with its own
 * word for one ("Line"), read from the chapter, never "Pledge class" (#8818).
 */
const CLASS = {
  entry: "group:g1",
  kind: "group",
  id: "g1",
  name: "Spring 2027",
  color: null,
  tier_id: null,
  user_ids: [],
};

describe("useChannelAccessFinder", () => {
  it("heads the classes with the chapter's own word", async () => {
    const client = {
      GET: vi.fn(async (path: string) => ({
        data:
          path === "/v1/chapters/current"
            ? { vocabulary: { class: "Line" } }
            : [],
        error: undefined,
      })),
    };
    const { result } = renderHook(
      () =>
        useChannelAccessFinder(null, [CLASS], {
          question: "see",
          allowPeople: false,
        }),
      { wrapper: createHookWrapper({ client, chapterId: "chapter-1" }) },
    );
    await waitFor(() =>
      expect(result.current.choices.map((each) => each.section)).toEqual([
        "Line",
      ]),
    );
  });
});
