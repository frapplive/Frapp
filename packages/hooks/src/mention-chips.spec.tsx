/**
 * A message's saved role picks as chips (#7614): whole, by the role's name
 * now and its colour, where the targets carry the roles by id; matched by
 * name as before where they don't, or where a message has no picks.
 */
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { normalizeRow, type RawChatMessage } from "@repo/chat-core/types";
import type { MentionChipTargets } from "@repo/validation";
import {
  MentionChipTargetsContext,
  roleChipsFor,
  useMentionChips,
} from "./mention-chips";

const ROLE_ID = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";
const GONE_ID = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";
const pick = { kind: "role" as const, id: ROLE_ID, label: "Social Chairs" };

/**
 * A message the way a screen gets one: the server's row, metadata and all,
 * through `normalizeRow`, so a pick the normalized row drops draws nothing.
 */
function serverMessage(
  metadata: Record<string, unknown>,
  mentions: string[] = [],
) {
  const row: RawChatMessage = {
    id: "m1",
    channel_id: "c1",
    sender_id: "u1",
    content: "@Social Chairs see you at six",
    metadata,
    mentions,
    created_at: "2026-12-13T12:00:00.000Z",
  };
  return normalizeRow(row);
}

describe("roleChipsFor", () => {
  it("names each pick by its role now, coloured where the colour paints", () => {
    const chips = roleChipsFor(
      [pick, { kind: "role", id: GONE_ID, label: "Old Board" }],
      [{ role_id: ROLE_ID, name: "Events Team", color: "#8fa8ff" }],
    );
    expect(chips.get("socialchairs")).toEqual({
      name: "Events Team",
      color: "#8FA8FF",
    });
    // A deleted role keeps the saved label, uncoloured.
    expect(chips.get("oldboard")).toEqual({ name: "Old Board", color: null });
  });

  it("paints no colour nobody checked for contrast, and no role with none", () => {
    const chips = roleChipsFor(
      [pick],
      [{ role_id: ROLE_ID, name: "Social Chairs", color: "#6B7280" }],
    );
    expect(chips.get("socialchairs")?.color).toBeNull();
    expect(
      roleChipsFor([pick], [{ role_id: ROLE_ID, name: "Social Chairs" }]).get(
        "socialchairs",
      )?.color,
    ).toBeNull();
  });
});

describe("useMentionChips with role picks", () => {
  const withTargets = (targets: MentionChipTargets) =>
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <MentionChipTargetsContext.Provider value={targets}>
          {children}
        </MentionChipTargetsContext.Provider>
      );
    };

  it("chips a picked spaced role whole, with its chip", () => {
    const { result } = renderHook(
      () => useMentionChips(serverMessage({ role_picks: [pick] }, ["u9"])),
      {
        wrapper: withTargets({
          members: [],
          roleNames: ["Social Chairs"],
          roles: [{ role_id: ROLE_ID, name: "Social Chairs", color: null }],
        }),
      },
    );
    expect(result.current.names).toContain("Social Chairs");
    expect(result.current("Social Chairs")).toBe(true);
    expect(result.current.roles?.get("socialchairs")?.name).toBe(
      "Social Chairs",
    );
  });

  it("ignores picks where the targets carry no roles by id, as today's screens' do", () => {
    const { result } = renderHook(
      () => useMentionChips(serverMessage({ role_picks: [pick] }, ["u9"])),
      { wrapper: withTargets({ members: [], roleNames: ["Social Chairs"] }) },
    );
    expect(result.current.roles).toBeUndefined();
  });

  it("draws a message with no picks as before", () => {
    const { result } = renderHook(() => useMentionChips(serverMessage({})), {
      wrapper: withTargets({
        members: [],
        roles: [{ role_id: ROLE_ID, name: "Social Chairs" }],
      }),
    });
    expect(result.current.roles).toBeUndefined();
    expect(result.current("Social Chairs")).toBe(false);
  });
});
