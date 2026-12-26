/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useConversationReaders } from "./conversation-readers";

const page = vi.hoisted(() => ({
  readers: undefined as { user_id: string }[] | undefined,
  roster: undefined as { user_id: string }[] | undefined,
  asked: [] as (boolean | undefined)[],
}));
vi.mock("./use-chat", () => ({
  useChannelMembers: (_id: string, options?: { enabled?: boolean }) => {
    page.asked.push(options?.enabled);
    return { data: page.readers };
  },
}));
vi.mock("./use-members", () => ({
  useChapterRoster: () => ({ data: page.roster }),
}));

const read = (type: string, member_ids?: string[]) =>
  renderHook(() => useConversationReaders({ id: "c1", type, member_ids }))
    .result.current;

describe("useConversationReaders", () => {
  beforeEach(() => {
    page.readers = undefined;
    page.roster = undefined;
    page.asked = [];
  });

  it("is a channel's readers, once they are read", () => {
    expect(read("PUBLIC")).toBeNull();
    page.readers = [{ user_id: "u1" }, { user_id: "u2" }];
    expect(read("ROLE_GATED")).toEqual(["u1", "u2"]);
    expect(page.asked).not.toContain(false);
  });

  it("is a direct conversation's own people, without reading members", () => {
    page.readers = [{ user_id: "u9" }];
    expect(read("GROUP_DM", ["u1", "u2"])).toEqual(["u1", "u2"]);
    expect(read("DM")).toBeNull();
    expect(page.asked).not.toContain(true);
  });

  it("leaves out whoever left the chapter, once the roster is read", () => {
    page.roster = [{ user_id: "u1" }, { user_id: "u3" }];
    expect(read("GROUP_DM", ["u1", "u2", "u3"])).toEqual(["u1", "u3"]);
  });
});
