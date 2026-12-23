import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import { createHookWrapper } from "./test-utils";
import { type CopySource, useCopyState } from "./use-copy-state";
import { useInviteLink, useInviteLinks } from "./use-invite-link";

/** The invite's link row, both apps alike (#8554). */

const made = { id: "l9", role: "Pledge", status: "pending", token: "tok-9" };

function setUp(first: Record<string, unknown> = {}) {
  const clipboard: string[] = [];
  const write = async (value: CopySource) => {
    clipboard.push(await value());
  };
  let answer: { yes: (link: typeof made) => void; no: (why: Error) => void };
  const mutateAsync = vi.fn(
    () => new Promise((yes, no) => (answer = { yes, no })),
  );
  const refetch = vi.fn();
  const onMakeFailed = vi.fn();
  const props = {
    open: true,
    role: "Pledge" as string | null,
    links: [] as unknown[] | undefined,
    isError: false,
    isFetching: false,
    ...first,
  };
  const hook = renderHook(
    (at: typeof props) =>
      useInviteLink({
        open: at.open,
        role: at.role,
        read: {
          data: at.links && { links: at.links, defaultRole: null },
          isError: at.isError,
          isFetching: at.isFetching,
          refetch,
        } as never,
        create: { mutateAsync, isPending: false } as never,
        copying: useCopyState(write, 2000, at.open),
        mint: (token) => `https://app.test/join?token=${token}`,
        onMakeFailed,
      }),
    { initialProps: props },
  );
  return {
    clipboard,
    mutateAsync,
    refetch,
    onMakeFailed,
    button: () => hook.result.current.button,
    press: () => act(() => hook.result.current.button.press()),
    set: (next: Partial<typeof props>) =>
      hook.rerender(Object.assign(props, next)),
    settle: (how: (a: typeof answer) => void) =>
      act(async () => {
        how(answer);
        await new Promise((done) => setTimeout(done, 0));
      }),
  };
}

describe("useInviteLink", () => {
  it("copies the link it makes, in the same press, and says so", async () => {
    const row = setUp();
    expect(row.button().label).toBe(WORDS.makeLink);
    row.press();
    expect(row.mutateAsync).toHaveBeenCalledWith({ role: "Pledge" });
    row.set({ links: [made] });
    await row.settle((a) => a.yes(made));
    expect(row.clipboard).toEqual(["https://app.test/join?token=tok-9"]);
    expect(row.button()).toMatchObject({
      label: WORDS.copyLink,
      shown: "copied",
    });
  });

  it("never offers Make a link before the links are read: making one turns off a live one", async () => {
    const row = setUp({ links: undefined, isFetching: true });
    expect(row.button().pending).toBe(true);
    row.press();
    expect(row.mutateAsync).not.toHaveBeenCalled();

    row.set({ isError: true, isFetching: false });
    expect(row.button()).toMatchObject({
      label: WORDS.tryAgain,
      pending: false,
    });
    row.press();
    expect(row.refetch).toHaveBeenCalled();
    expect(row.mutateAsync).not.toHaveBeenCalled();
  });

  it.each([
    ["the invite was closed", { open: false }],
    ["another role was picked", { role: "Alumni" }],
  ])("copies nothing when %s while it was made", async (_, moved) => {
    const row = setUp();
    row.press();
    row.set(moved);
    await row.settle((a) => a.yes(made));
    expect(row.clipboard).toEqual([]);
    expect(row.button().shown).toBeNull();
  });

  it("says why when the link can't be made, and not that a copy failed", async () => {
    const row = setUp();
    row.press();
    const why = new Error("403");
    await row.settle((a) => a.no(why));
    expect(row.onMakeFailed).toHaveBeenCalledWith(why);
    expect(row.button().shown).toBeNull();
  });
});

describe("useInviteLinks", () => {
  function links(prospect: { candidateId: string } | undefined) {
    const GET = vi.fn(async () => ({
      data: { links: [made], default_role: null },
    }));
    const POST = vi.fn(async () => ({ data: { ...made, id: "l10" } }));
    const hook = renderHook(
      (at: { prospect: typeof prospect }) =>
        useInviteLinks({ open: true, prospect: at.prospect }),
      {
        initialProps: { prospect },
        wrapper: createHookWrapper({
          client: { GET, POST },
          chapterId: "c1",
        }),
      },
    );
    return { ...hook, GET, POST };
  }

  it("shares the chapter's link for each role in the app's own invite", async () => {
    const { result, GET } = links(undefined);
    await waitFor(() => expect(result.current.read.data).toBeDefined());
    expect(GET).toHaveBeenCalled();
  });

  it("makes a prospect a link of their own, and never hands it to another", async () => {
    const { result, rerender, GET, POST } = links({ candidateId: "p1" });
    expect(result.current.read.data?.links).toEqual([]);
    await act(async () => {
      await result.current.create.mutateAsync({ role: "Pledge" });
    });
    expect(POST).toHaveBeenCalledWith("/v1/invites", {
      body: { role: "Pledge", rush_candidate_id: "p1" },
    });
    expect(result.current.read.data?.links.map((link) => link.id)).toEqual([
      "l10",
    ]);
    expect(GET).not.toHaveBeenCalled();
    rerender({ prospect: { candidateId: "p2" } });
    expect(result.current.read.data?.links).toEqual([]);
  });
});
