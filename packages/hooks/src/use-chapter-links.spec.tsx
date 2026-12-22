import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  useChapterLinks,
  useCreateChapterLink,
  useEmailInvites,
} from "./use-invites";
import { createHookWrapper } from "./test-utils";

/**
 * Chapter links per role (#5633): what the hooks send and read, and the
 * picker state both apps' sections share.
 */

const wrapperFor = (client: unknown) =>
  createHookWrapper({ client, chapterId: "chapter-1" });

/** A link as the API sends it. */
const API_LINK = {
  id: "link-1",
  token: "token-1",
  role: "Brother",
  extra_roles: ["Photographer"],
  email: null,
  status: "pending" as const,
  expires_at: "2026-11-26T12:00:00.000Z",
  used_at: null,
  revoked_at: null,
  created_at: "2026-11-19T12:00:00.000Z",
  reusable: true,
};

/** The same link as the hooks read it (#8315). */
const LINK = { ...API_LINK, extraRoles: ["Photographer"] };

describe("useChapterLinks / useCreateChapterLink (#5633)", () => {
  it("reads every link and the role a link with none named gets", async () => {
    const GET = vi.fn().mockResolvedValue({
      data: { link: API_LINK, links: [API_LINK], default_role: "Brother" },
      error: undefined,
    });
    const { result } = renderHook(() => useChapterLinks(), {
      wrapper: wrapperFor({ GET }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      links: [LINK],
      defaultRole: "Brother",
    });
  });

  it("sends the role the officer picked", async () => {
    const POST = vi
      .fn()
      .mockResolvedValue({ data: API_LINK, error: undefined });
    const { result } = renderHook(() => useCreateChapterLink(), {
      wrapper: wrapperFor({ POST }),
    });
    await act(() => result.current.mutateAsync({ role: "Pledge" }));
    expect(POST).toHaveBeenCalledWith("/v1/invites/chapter-link", {
      body: { role: "Pledge" },
    });
  });

  it("puts the new link in its role's place at once, before the read answers (#8554)", async () => {
    const brother = { ...LINK, id: "link-2", token: "token-2" };
    const pledge = { ...LINK, id: "link-3", role: "Pledge" };
    const GET = vi
      .fn()
      .mockResolvedValueOnce({
        data: { link: LINK, links: [LINK, pledge], default_role: "Brother" },
        error: undefined,
      })
      // The read after the write never answers.
      .mockReturnValue(new Promise(() => undefined));
    const POST = vi.fn().mockResolvedValue({ data: brother, error: undefined });
    const { result } = renderHook(
      () => ({ read: useChapterLinks(), make: useCreateChapterLink() }),
      { wrapper: wrapperFor({ GET, POST }) },
    );
    await waitFor(() => expect(result.current.read.isSuccess).toBe(true));
    await act(() => result.current.make.mutateAsync({ role: "Brother" }));
    await waitFor(() =>
      expect(result.current.read.data?.links).toEqual([brother, pledge]),
    );
  });

  it("leaves a live link for other roles in place beside the new one (#8315)", async () => {
    const plain = {
      ...LINK,
      id: "link-plain",
      extra_roles: [],
      extraRoles: [],
    };
    const made = { ...LINK, id: "link-2", token: "token-2" };
    const GET = vi
      .fn()
      .mockResolvedValueOnce({
        data: { link: plain, links: [plain], default_role: "Brother" },
        error: undefined,
      })
      .mockReturnValue(new Promise(() => undefined));
    const POST = vi.fn().mockResolvedValue({ data: made, error: undefined });
    const { result } = renderHook(
      () => ({ read: useChapterLinks(), make: useCreateChapterLink() }),
      { wrapper: wrapperFor({ GET, POST }) },
    );
    await waitFor(() => expect(result.current.read.isSuccess).toBe(true));
    await act(() =>
      result.current.make.mutateAsync({
        role: "Brother",
        extraRoles: ["Photographer"],
      }),
    );
    await waitFor(() =>
      expect(result.current.read.data?.links).toEqual([made, plain]),
    );
  });

  it("sends the other roles only when there are some (#8315)", async () => {
    const POST = vi
      .fn()
      .mockResolvedValue({ data: API_LINK, error: undefined });
    const { result } = renderHook(() => useCreateChapterLink(), {
      wrapper: wrapperFor({ POST }),
    });
    await act(() =>
      result.current.mutateAsync({
        role: "Pledge",
        extraRoles: ["Photographer", "Social chair"],
      }),
    );
    expect(POST).toHaveBeenLastCalledWith("/v1/invites/chapter-link", {
      body: { role: "Pledge", extra_roles: ["Photographer", "Social chair"] },
    });
    await act(() => result.current.mutateAsync({ extraRoles: [] }));
    expect(POST).toHaveBeenLastCalledWith("/v1/invites/chapter-link", {
      body: {},
    });
  });
});

describe("useEmailInvites (#8315)", () => {
  it("sends the other roles only when there are some", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: { invites: [], failed: [] },
      error: undefined,
    });
    const { result } = renderHook(() => useEmailInvites(), {
      wrapper: wrapperFor({ POST }),
    });
    await act(() =>
      result.current.mutateAsync({
        role: "Pledge",
        extraRoles: ["Photographer"],
        emails: ["a@example.edu"],
      }),
    );
    expect(POST).toHaveBeenLastCalledWith("/v1/invites/email", {
      body: {
        role: "Pledge",
        extra_roles: ["Photographer"],
        emails: ["a@example.edu"],
      },
    });
    await act(() =>
      result.current.mutateAsync({
        role: "Pledge",
        extraRoles: [],
        emails: ["a@example.edu"],
      }),
    );
    expect(POST).toHaveBeenLastCalledWith("/v1/invites/email", {
      body: { role: "Pledge", emails: ["a@example.edu"] },
    });
  });
});
