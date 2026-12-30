import { createElement, type ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useConversationFace, useGroupFaces } from "./conversation-face";
import { memberAvatarPaintByHue } from "./member-avatar-color";
import { MemberAvatarPaintContext } from "./member-avatar-paint";
import {
  directFixture,
  sharedGroupFixture,
} from "./shared-conversation-fixtures";
import { createHookWrapper } from "./test-utils";

const paint = memberAvatarPaintByHue((hue) => ({ fill: hue, text: "ink" }));

/** Kai is on this chapter's roster too, with another photo and a role's color. */
const client = {
  GET: async (path: string) => ({
    data:
      path === "/v1/users/me"
        ? { id: "me" }
        : path === "/v1/members/roster"
          ? [
              {
                id: "m1",
                user_id: "kai",
                display_name: "Kai",
                avatar_url: "https://cdn.test/here.png",
                role_color: "#ff0000",
              },
            ]
          : [],
  }),
};

describe("useConversationFace", () => {
  const Outer = createHookWrapper({ client, chapterId: "chapter-1" });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      Outer,
      null,
      createElement(
        MemberAvatarPaintContext.Provider,
        { value: paint },
        children,
      ),
    );

  it("is the roster's in a DM, and what came with them from another chapter", async () => {
    const { result } = renderHook(useConversationFace, { wrapper });
    const dm = { id: "d1", type: "DM", member_ids: ["me", "kai"] };
    await waitFor(() =>
      expect(result.current(dm)).toEqual({
        src: "https://cdn.test/here.png",
        tint: paint("kai", "#ff0000"),
      }),
    );
    expect(result.current(directFixture("d2"))).toEqual({
      src: "https://cdn.test/kai.png",
      tint: paint("kai", null),
      chapter: expect.objectContaining({ name: "Delta Nu Rho" }),
    });
  });

  it("is nobody's for a group, and has no letters once the chapter's name is gone", () => {
    const { result } = renderHook(useConversationFace, { wrapper });
    expect(
      result.current({ id: "g", type: "GROUP_DM", member_ids: ["a", "b"] }),
    ).toBeUndefined();
    const { chapter, person } = directFixture("d2");
    expect(
      result.current(
        directFixture("d2", {
          person: { ...person, user_id: null, avatar_url: null },
          chapter: { ...chapter, id: null, name: null },
        }),
      ),
    ).toEqual({ src: null, tint: null });
  });

  it("is a group's first few others, by the names they go by there", async () => {
    const { result } = renderHook(useGroupFaces, { wrapper });
    const own = { id: "g", type: "GROUP_DM", member_ids: ["me", "kai", "b"] };
    await waitFor(() =>
      expect(result.current(own, 1)).toEqual([
        {
          key: "kai",
          name: "Kai",
          src: "https://cdn.test/here.png",
          tint: paint("kai", "#ff0000"),
        },
      ]),
    );
    // On the roster here too, and there for another chapter.
    expect(result.current(sharedGroupFixture("g-1"), 3)).toEqual([
      {
        key: "kai",
        name: "Kai Reyes",
        src: "https://cdn.test/kai.png",
        tint: paint("kai", null),
      },
      {
        key: "reid",
        name: "Reid Miller",
        src: null,
        tint: paint("reid", null),
      },
    ]);
    expect(result.current(directFixture("d2"), 3)).toEqual([]);
  });
});
