/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { errorCopy } from "./error-copy";
import { rushKeys } from "./rush-keys";
import { FrappClientProvider } from "./use-frapp-client";
import {
  interestFormKeys,
  useCandidateForm,
  useConfirmFormReferrer,
  useDismissFormNamesake,
  useDismissFormReferrer,
  useLinkFormNamesake,
  useInterestFormSettings,
  useSubmitInterestForm,
  useUpdateInterestForm,
  useWithdrawInterestForm,
} from "./use-interest-form";
import { rushPipelineKeys } from "./use-rush-pipeline";

/**
 * The chapter's answers on a form prospect (#5985): a refusal in members'
 * words, what each answer reloads, and pending held until the reload lands.
 */

const CHAPTER = "chapter-1";

function setup(client: {
  GET?: unknown;
  POST?: unknown;
  PATCH?: unknown;
  DELETE?: unknown;
}) {
  const queryClient = new QueryClient({
    // Web sends a failed write again unless the hook says not to.
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: 2, retryDelay: 0 },
    },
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
    const GET = vi.fn().mockResolvedValue({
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
      rushKeys.detail(CHAPTER, "p0"),
    ]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey });
    }
    // The form prospect is deleted: its form is not asked for again.
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("says a refusal in the API's words, and reloads so the stale ask goes", async () => {
    const message =
      "This prospect was given a bid or joined. Undo that before linking them.";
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

describe("each answer", () => {
  it.each([
    ["merge", useLinkFormNamesake, "POST", "namesake"],
    ["different people", useDismissFormNamesake, "DELETE", "namesake"],
    ["confirm the referrer", useConfirmFormReferrer, "POST", "referrer"],
    ["not the referrer", useDismissFormReferrer, "DELETE", "referrer"],
  ] as const)(
    "%s goes to its own route once, and says a failure before the reload",
    async (_answer, useAnswer, verb, ask) => {
      const order: string[] = [];
      const send = vi.fn().mockRejectedValue(new TypeError("network"));
      const { wrapper, invalidate } = setup({ [verb]: send });
      invalidate.mockImplementation(async () => {
        order.push("reload");
      });
      const { result } = renderHook(
        () => useAnswer({ onRefused: () => order.push("said") }),
        { wrapper },
      );
      await act(async () => {
        await result.current.mutateAsync("p1").catch(() => undefined);
      });
      expect(send.mock.calls).toEqual([
        [
          `/v1/rush/candidates/{id}/form/${ask}`,
          { params: { path: { id: "p1" } } },
        ],
      ]);
      expect(order).toEqual(["said", "reload", "reload"]);
    },
  );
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

describe("useUpdateInterestForm", () => {
  const view = (...titles: string[]) => ({
    data: {
      offered: true,
      labels: [],
      form: { questions: titles.map((title) => ({ id: title, title })) },
    },
    error: undefined,
  });

  it("sends one change at a time, each made to the list the last one left", async () => {
    const landing: ((value: unknown) => void)[] = [];
    const PATCH = vi.fn<
      (
        path: string,
        sent: { body: { questions?: object[] } },
      ) => Promise<unknown>
    >(() => new Promise((resolve) => landing.push(resolve)));
    const GET = vi.fn().mockResolvedValue(view("Major"));
    const { wrapper } = setup({ GET, PATCH });
    const { result } = renderHook(
      () => ({
        settings: useInterestFormSettings(),
        // Two pages of the form, each with its own save.
        one: useUpdateInterestForm(),
        other: useUpdateInterestForm(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.settings.isSuccess).toBe(true));
    const add = (title: string) => (now: readonly object[]) =>
      ({ questions: [...now, { id: title, title }] }) as never;

    act(() => {
      result.current.one.mutate(add("Hometown"));
      result.current.other.mutate(add("Year"));
    });
    await waitFor(() => expect(PATCH).toHaveBeenCalled());
    expect(PATCH).toHaveBeenCalledTimes(1);

    await act(async () => landing[0]!(view("Major", "Hometown")));
    await waitFor(() => expect(PATCH).toHaveBeenCalledTimes(2));
    expect(PATCH.mock.calls[1]![1].body.questions).toEqual([
      { id: "Major", title: "Major" },
      { id: "Hometown", title: "Hometown" },
      { id: "Year", title: "Year" },
    ]);
    await act(async () => landing[1]!(view("Major", "Hometown", "Year")));
  });

  it("sends no list while the form isn't read, which would empty it", async () => {
    const PATCH = vi.fn();
    const { wrapper } = setup({ PATCH });
    const { result } = renderHook(useUpdateInterestForm, { wrapper });
    await act(() =>
      expect(
        result.current.mutateAsync((now) => ({ questions: [...now] })),
      ).rejects.toThrow(),
    );
    expect(PATCH).not.toHaveBeenCalled();
  });
});

describe("the public page's writes that spend a link (#8445)", () => {
  it.each([
    [
      "the form",
      () => useSubmitInterestForm("sigma-chi").mutateAsync as unknown as Send,
    ],
    [
      "a withdrawal",
      () => useWithdrawInterestForm().mutateAsync as unknown as Send,
    ],
  ])("sends %s once when its answer is lost", async (_name, useSend) => {
    const POST = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const { wrapper } = setup({ POST });
    const { result } = renderHook(useSend, { wrapper });
    await act(async () => {
      await expect(result.current({})).rejects.toThrow("Failed to fetch");
    });
    expect(POST).toHaveBeenCalledTimes(1);
  });
});

type Send = (body: object) => Promise<unknown>;
