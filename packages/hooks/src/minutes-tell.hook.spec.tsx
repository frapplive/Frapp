import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MINUTES_DRAFT_COPY, type MinutesDraftTellRow } from "@repo/validation";

/**
 * `useMinutesTellLabel` (#7531): who a draft's To tell row goes to, in
 * words. It reads the chat's list only for a row sent to a conversation.
 */
const reads = vi.hoisted(() => ({
  channels: { data: undefined as unknown },
  channelsEnabled: [] as (boolean | undefined)[],
  viewerEnabled: [] as (boolean | undefined)[],
}));

vi.mock("./use-chat", () => ({
  useChannels: (options?: { enabled?: boolean }) => {
    reads.channelsEnabled.push(options?.enabled);
    return reads.channels;
  },
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: { me: "Paula Officer", tess: "Tess Vaughn", sam: "Sam Whitlock" },
  }),
}));
vi.mock("./use-user", () => ({
  useViewerUserId: (options?: { enabled?: boolean }) => {
    reads.viewerEnabled.push(options?.enabled);
    return "me";
  },
}));

import { useMinutesTellLabel } from "./minutes-tell";

const row = (patch: Partial<MinutesDraftTellRow>): MinutesDraftTellRow => ({
  index: 0,
  message: "The retreat moved to Saturday.",
  to: { kind: "open" },
  toLabel: null,
  note: null,
  ...patch,
});

beforeEach(() => {
  reads.channels = {
    data: [
      { id: "general", name: "general", type: "PUBLIC", member_ids: [] },
      {
        id: "group",
        name: "",
        type: "GROUP_DM",
        member_ids: ["me", "tess", "sam"],
      },
    ],
  };
  reads.channelsEnabled = [];
  reads.viewerEnabled = [];
});

const label = (one: MinutesDraftTellRow) =>
  renderHook(() => useMinutesTellLabel(one)).result.current;

describe("useMinutesTellLabel", () => {
  it("says a member by the name the row carries, and reads no chat for it", () => {
    expect(
      label(row({ to: { kind: "member", userId: "tess" }, toLabel: "Tess Vaughn" })),
    ).toBe("Tess Vaughn");
    expect(reads.channelsEnabled.every((on) => on === false)).toBe(true);
    expect(reads.viewerEnabled.every((on) => on === false)).toBe(true);
  });

  it("is null for a row nobody is picked for, so the chip says Pick who to tell", () => {
    expect(label(row({}))).toBeNull();
    expect(reads.channelsEnabled.every((on) => on === false)).toBe(true);
  });

  it("says a channel as #name, reading the chat only for it", () => {
    expect(label(row({ to: { kind: "channel", channelId: "general" } }))).toBe(
      "#general",
    );
    expect(reads.channelsEnabled).toContain(true);
    expect(reads.viewerEnabled).toContain(true);
  });

  it("names a group conversation by its other people", () => {
    expect(label(row({ to: { kind: "channel", channelId: "group" } }))).toBe(
      "Tess Vaughn, Sam Whitlock",
    );
  });

  it("says A conversation for one not in the list, or before the list is read", () => {
    expect(label(row({ to: { kind: "channel", channelId: "gone" } }))).toBe(
      MINUTES_DRAFT_COPY.aConversation,
    );
    reads.channels = { data: undefined };
    expect(label(row({ to: { kind: "channel", channelId: "general" } }))).toBe(
      MINUTES_DRAFT_COPY.aConversation,
    );
  });
});
