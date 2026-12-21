/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { errorCopy } from "./error-copy";
import { FrappClientProvider } from "./use-frapp-client";
import {
  interestFormKeys,
  useCandidateForm,
  useConfirmFormReferrer,
  useLinkFormNamesake,
} from "./use-interest-form";
import { rushPipelineKeys } from "./use-rush-pipeline";

/**
 * The chapter's answers on a form prospect (#5985): a refusal in members'
 * words, what each answer reloads, and pending held until the reload lands.
 */

const CHAPTER = "chapter-1";

function setup(client: { GET?: unknown; POST?: unknown }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <FrappClientProvider
      client={client as unknown as ReturnType<typeof createFrappClient>}
      chapterId={CHAPTER}
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </FrappClientProvider>
  );
  Wrapper.displayName = "InterestFormWrapper";
  return { wrapper: Wrapper, invalidate };
}

const SUBMISSION = { email: "owen@example.edu", answers: [] };

describe("useLinkFormNamesake", () => {
  it("opens the prospect that remains, reloads what moved, and never reads the gone one again", async () => {
    const GET = vi
      .fn()
      .mockResolvedValue({
        data: { submission: SUBMISSION },
        error: undefined,
      });
    const POST = vi
      .fn()
      .mockResolvedValue({ data: { candidate_id: "p0" }, error: undefined });
    const onLinked = vi.fn();
    const { wrapper, invalidate } = setup({ GET, POST });
    const { result } = renderHook(
      () => ({
        form: useCandidateForm("p1"),
        link: useLinkFormNamesake({ onLinked }),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.form.isSuccess).toBe(true));
    expect(GET).toHaveBeenCalledTimes(1);

    await act(() => result.current.link.mutateAsync("p1"));

    expect(onLinked).toHaveBeenCalledWith("p0");
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: interestFormKeys.candidate(CHAPTER, "p1"),
      refetchType: "none",
    });
    for (const queryKey of [
      interestFormKeys.candidate(CHAPTER, "p0"),
      rushPipelineKeys.notes(CHAPTER, "p0"),
      rushPipelineKeys.contacts(CHAPTER, "p0"),
      rushPipelineKeys.pipeline(CHAPTER),
    ]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey });
    }
    // The form prospect is deleted: its form is not asked for again.
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("says a refusal in the API's words, and reloads so the stale ask goes", async () => {
    const message =
      "This prospect has an open or accepted bid. Rescind it before linking them.";
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: {
        statusCode: 409,
        code: "interest_form.namesake.has_bid",
        message,
      },
    });
    const onLinked = vi.fn();
    const { wrapper, invalidate } = setup({ POST });
    const { result } = renderHook(() => useLinkFormNamesake({ onLinked }), {
      wrapper,
    });
    let caught: unknown;
    await act(() =>
      result.current.mutateAsync("p1").catch((error: unknown) => {
        caught = error;
      }),
    );
    expect(errorCopy(caught)).toBe(message);
    expect(onLinked).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: interestFormKeys.candidate(CHAPTER, "p1"),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: rushPipelineKeys.pipeline(CHAPTER),
    });
  });
});

describe("useConfirmFormReferrer", () => {
  it("stays pending until the form's reload lands", async () => {
    let land: (value: unknown) => void = () => undefined;
    const GET = vi
      .fn()
      .mockResolvedValueOnce({
        data: { submission: SUBMISSION },
        error: undefined,
      })
      .mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    const POST = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: undefined });
    const { wrapper } = setup({ GET, POST });
    const { result } = renderHook(
      () => ({
        form: useCandidateForm("p1"),
        confirm: useConfirmFormReferrer(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.form.isSuccess).toBe(true));
    act(() => result.current.confirm.mutate("p1"));
    await waitFor(() => expect(GET).toHaveBeenCalledTimes(2));
    expect(result.current.confirm.isPending).toBe(true);
    await act(async () => {
      land({ data: { submission: SUBMISSION }, error: undefined });
    });
    await waitFor(() => expect(result.current.confirm.isPending).toBe(false));
  });
});
