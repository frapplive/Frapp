import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAPTER_ALREADY_ON_FRAPP_CODE } from "@repo/validation";
import { useCouncilChapterSteps } from "./council-chapter-steps";
import { useAffiliationStepRunner } from "./council-joining";
import type { CouncilChapterInvite } from "./council-chapter-invites";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import type { InviteCandidate } from "./use-council-chapters";

const captured = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", async (original) => ({
  ...(await original<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: captured,
}));

const invite = vi.hoisted(() => vi.fn());
vi.mock("./use-council-chapters", async (original) => ({
  ...(await original<typeof import("./use-council-chapters")>()),
  useDecideCouncilChapter: () => ({ mutateAsync: vi.fn() }),
  useInviteChapter: () => ({ mutateAsync: invite, isPending: false }),
}));

const client = {
  GET: vi.fn(),
  POST: vi.fn(),
  DELETE: vi.fn(),
};
const steps = (props: Parameters<typeof useCouncilChapterSteps>[0]) =>
  renderHook(() => useCouncilChapterSteps(props), {
    wrapper: createHookWrapper({
      client,
      queryClient: createTestQueryClient(),
      chapterId: "council-1",
    }),
  });

/** The invited row lands under every member's, so the press says itself. */
describe("useCouncilChapterSteps: inviting", () => {
  const candidate = {
    chapter: { id: "chapter-9", name: "Delta Rho" },
    offered: true,
  } as InviteCandidate;
  const option = {
    value: "chapter-9",
    chapter: candidate.chapter,
    onFrapp: true,
    candidate,
  } as const;
  beforeEach(() => {
    invite.mockReset().mockResolvedValue({});
  });

  it.each([
    [false, "Invite sent"],
    [true, "Invite saved"],
  ])("with the council held %s, says %s", async (held, line) => {
    const tell = vi.fn();
    const { result } = steps({ held, tell });
    await act(async () => result.current.invite(option));
    expect(invite).toHaveBeenCalledWith("chapter-9");
    expect(tell.mock.calls).toEqual([[line]]);
  });

  it("says only the failure when it didn't go", async () => {
    invite.mockRejectedValue(new Error("x"));
    const tell = vi.fn();
    const { result } = steps({ held: false, tell });
    await act(async () => result.current.invite(option));
    expect(tell).toHaveBeenCalledTimes(1);
    expect(tell).toHaveBeenCalledWith(expect.any(String), "failed");
  });
});

/** A chapter that isn't on Frapp yet, by an officer's email (#9071). */
describe("useCouncilChapterSteps: an officer's email", () => {
  const listed = { directory_id: "dir-1", name: "Delta Rho" };
  const option = {
    value: "dir-1",
    chapter: listed,
    onFrapp: false,
    listed,
  } as never;
  const sent = {
    id: "ci-1",
    chapter: listed,
    email: "casey@cru.example",
    chapter_id: null,
    created_at: "2026-12-24T12:00:00",
  } as CouncilChapterInvite;
  beforeEach(() => {
    invite.mockReset().mockResolvedValue({});
    client.POST.mockReset().mockResolvedValue({ data: sent });
    client.DELETE.mockReset().mockResolvedValue({});
    captured.mockClear();
  });

  it("asks for it, holds Invite until there is one, then sends it", async () => {
    const tell = vi.fn();
    const { result } = steps({ held: false, tell });
    act(() => result.current.invite(option));
    expect(result.current.email).toMatchObject({
      title: "Invite Delta Rho",
      email: "",
      changed: false,
      unmet: "Email needed",
    });
    act(() => result.current.email.setEmail("casey"));
    expect(result.current.email.unmet).toBe("Email needed");
    await act(async () => result.current.email.send());
    expect(client.POST).not.toHaveBeenCalled();

    act(() => result.current.email.setEmail(" casey@cru.example "));
    expect(result.current.email.unmet).toBeNull();
    await act(async () => result.current.email.send());
    expect(client.POST).toHaveBeenCalledWith("/v1/council/chapters/invites", {
      body: { directory_id: "dir-1", email: "casey@cru.example" },
    });
    expect(result.current.email.chapter).toBeNull();
    expect(tell.mock.calls).toEqual([["Invite sent"]]);
    expect(captured).toHaveBeenCalledWith("council-link", {
      side: "council",
      action: "invite-email",
      ok: true,
    });
    expect(invite).not.toHaveBeenCalled();
  });

  it("says it is saved while the council waits for approval", async () => {
    const tell = vi.fn();
    const { result } = steps({ held: true, tell });
    act(() => result.current.invite(option));
    act(() => result.current.email.setEmail("casey@cru.example"));
    await act(async () => result.current.email.send());
    expect(tell.mock.calls).toEqual([["Invite saved"]]);
  });

  it("keeps what was typed when it didn't go", async () => {
    client.POST.mockResolvedValue({ error: { message: "x" } });
    const tell = vi.fn();
    const { result } = steps({ held: false, tell });
    act(() => result.current.invite(option));
    act(() => result.current.email.setEmail("casey@cru.example"));
    await act(async () => result.current.email.send());
    expect(result.current.email.email).toBe("casey@cru.example");
    expect(tell).toHaveBeenCalledWith(expect.any(String), "failed");
  });

  it("closes when somebody set the chapter up meanwhile", async () => {
    client.POST.mockResolvedValue({
      error: { code: CHAPTER_ALREADY_ON_FRAPP_CODE, message: "x" },
    });
    const tell = vi.fn();
    const { result } = steps({ held: false, tell });
    act(() => result.current.invite(option));
    act(() => result.current.email.setEmail("casey@cru.example"));
    await act(async () => result.current.email.send());
    expect(result.current.email.chapter).toBeNull();
    expect(tell).toHaveBeenCalledWith(expect.any(String), "failed");
  });

  it("changes the address, never to the one it has", async () => {
    const { result } = steps({ held: false, tell: vi.fn() });
    act(() => result.current.emailInvite.changeEmail(sent));
    expect(result.current.email).toMatchObject({
      email: "casey@cru.example",
      changed: false,
      unmet: "Nothing changed",
    });
    act(() => result.current.email.setEmail("rusty@cru.example"));
    await act(async () => result.current.email.send());
    expect(client.POST).toHaveBeenCalledTimes(1);
  });

  it("asks before cancelling one", async () => {
    const { result } = steps({ held: false, tell: vi.fn() });
    act(() => result.current.emailInvite.cancel(sent));
    expect(result.current.asking?.name).toBe("Delta Rho");
    expect(client.DELETE).not.toHaveBeenCalled();
    await act(async () => result.current.confirm());
    expect(client.DELETE).toHaveBeenCalledWith(
      "/v1/council/chapters/invites/{inviteId}",
      { params: { path: { inviteId: "ci-1" } } },
    );
    expect(result.current.asking).toBeNull();
    expect(captured).toHaveBeenCalledWith("council-link", {
      side: "council",
      action: "cancel-email",
      ok: true,
    });
  });

  it("closes only the form it was sent from", async () => {
    let answer!: (value: unknown) => void;
    client.POST.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = steps({ held: false, tell: vi.fn() });
    act(() => result.current.invite(option));
    act(() => result.current.email.setEmail("casey@cru.example"));
    let sending!: void | Promise<void>;
    await act(async () => {
      sending = result.current.email.send();
    });
    const other = { directory_id: "dir-2", name: "Lambda Mu" };
    act(() =>
      result.current.invite({
        value: "dir-2",
        chapter: other,
        onFrapp: false,
        listed: other,
      } as never),
    );
    await act(async () => {
      answer({ data: sent });
      await sending;
    });
    expect(result.current.email.title).toBe("Invite Lambda Mu");
  });

  it("invites the chapter itself once somebody else set it up", async () => {
    const { result } = steps({ held: false, tell: vi.fn() });
    await act(async () => result.current.emailInvite.inviteNow(sent));
    expect(invite).not.toHaveBeenCalled();
    await act(async () =>
      result.current.emailInvite.inviteNow({ ...sent, chapter_id: "ch-9" }),
    );
    expect(invite).toHaveBeenCalledWith("ch-9");
  });
});

/** The affiliation pages' one step runner (#8307). */
describe("useAffiliationStepRunner", () => {
  it("clears only the row whose step settled, and refuses a second press on a busy row", async () => {
    const settles: Record<string, () => void> = {};
    const step = (key: string) => () =>
      new Promise<void>((resolve) => (settles[key] = resolve));
    const say = vi.fn();
    const { result } = renderHook(() => useAffiliationStepRunner(say));

    let a!: Promise<void>;
    let b!: Promise<void>;
    act(() => {
      a = result.current.run("a", step("a"), "failed");
      b = result.current.run("b", step("b"), "failed");
    });
    const again = vi.fn(() => Promise.resolve());
    await act(() => result.current.run("b", again, "failed"));
    expect(again).not.toHaveBeenCalled();

    await act(async () => {
      settles.a!();
      await a;
    });
    expect(result.current.isBusy("a")).toBe(false);
    expect(result.current.isBusy("b")).toBe(true);

    await act(async () => {
      settles.b!();
      await b;
    });
    expect(result.current.isBusy("b")).toBe(false);
    expect(say).not.toHaveBeenCalled();
  });

  it("says a failed step in the fallback's words", async () => {
    const say = vi.fn();
    const { result } = renderHook(() => useAffiliationStepRunner(say));
    await act(() =>
      result.current.run(
        "a",
        () => Promise.reject(new Error("x")),
        "Couldn't.",
      ),
    );
    expect(say).toHaveBeenCalledTimes(1);
    expect(result.current.isBusy("a")).toBe(false);
  });
});
