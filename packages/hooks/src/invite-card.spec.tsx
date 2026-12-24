import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  inviteSharerName,
  possibleExistingMemberLine,
  type InviteDetails,
  type InviteSharer,
} from "./invite-card";
import { useInviteDetails } from "./use-invites";
import { createHookWrapper } from "./test-utils";

/** The card a visitor sees before they have an account (#5625). */

function wrapperFor(client: unknown) {
  const queryClient = new QueryClient();
  return createHookWrapper({ client, queryClient, displayName: "Wrapper" });
}

const DETAILS: InviteDetails = {
  chapter_name: "Phi Gamma Delta",
  university: "Rensselaer Polytechnic Institute",
  mark_text: "FIJI",
  accent_color: null,
  invited_by: "Paul Carlson",
  role: null,
  extra_roles: [],
  expires_at: "2026-11-26T20:00:00.000Z",
  state: "live",
  chapter_id: "00000000-0000-4000-8000-000000000001",
  member_count: 41,
  sent_at: "2026-11-14T12:00:00.000Z", // noon UTC: the same day in every CI time zone
  sharer: null,
  house: null,
};

describe("useInviteDetails (#5625)", () => {
  it("asks nothing until there is an invite", () => {
    const POST = vi.fn();
    const { result } = renderHook(() => useInviteDetails(null), {
      wrapper: wrapperFor({ POST }),
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(POST).not.toHaveBeenCalled();
  });

  it("sends the token in the body and returns the card", async () => {
    const POST = vi.fn().mockResolvedValue({ data: DETAILS, error: undefined });
    const { result } = renderHook(() => useInviteDetails("token-1"), {
      wrapper: wrapperFor({ POST }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(POST).toHaveBeenCalledWith("/v1/invites/details", {
      signal: expect.any(AbortSignal),
      body: { token: "token-1" },
    });
    expect(result.current.data).toEqual(DETAILS);
  });

  it("doesn't retry a link that was never an invite", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: { statusCode: 404, message: "Invite not found" },
    });
    const { result } = renderHook(() => useInviteDetails("nope"), {
      wrapper: wrapperFor({ POST }),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(POST).toHaveBeenCalledTimes(1);
  });
});

describe("inviteSharerName", () => {
  const MARCUS: InviteSharer = {
    first_name: "Marcus",
    last_initial: "H",
    role_title: "President",
    avatar_url: null,
  };

  it("is a first name and a last initial, never more", () => {
    expect(inviteSharerName(MARCUS)).toBe("Marcus H.");
    expect(inviteSharerName({ ...MARCUS, last_initial: null })).toBe("Marcus");
    expect(inviteSharerName({ ...MARCUS, first_name: null })).toBeNull();
    expect(inviteSharerName(null)).toBeNull();
  });
});

describe("possibleExistingMemberLine (#5775)", () => {
  it("reads the refusal's line naming who is already in", () => {
    expect(
      possibleExistingMemberLine({
        statusCode: 409,
        code: "invite.possible_existing_member",
        message: "Kamryn Gavin is already a member of Sigma Chi.",
      }),
    ).toBe("Kamryn Gavin is already a member of Sigma Chi.");
  });

  it("is null for an ordinary 409, which means already in", () => {
    expect(
      possibleExistingMemberLine({
        statusCode: 409,
        message: "Already a member of this chapter",
      }),
    ).toBeNull();
  });
});
