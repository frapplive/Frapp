"use client";

import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { errorCopy, MemberFacingError } from "./error-copy";
import { rushKeys } from "./rush-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { rushPipelineKeys, type RushPipeline } from "./use-rush-pipeline";

/**
 * A chapter's interest form (#5977, `spec/behavior/ifc-recruitment.md`
 * § Chapter interest forms): its settings on the Recruitment module page,
 * web and the phone alike, a candidate's form answers, and the public page
 * at `/f/<form-slug>`, which needs no account.
 */

export type InterestFormSettings =
  components["schemas"]["InterestFormSettingsDto"];
export type InterestFormQuestion =
  components["schemas"]["InterestFormQuestionDto"];
export type InterestFormUpdate = components["schemas"]["UpdateInterestFormDto"];
export type PublicInterestForm = components["schemas"]["PublicInterestFormDto"];
export type InterestFormVerified =
  components["schemas"]["InterestFormVerifiedDto"];
export type InterestFormSubmitted =
  components["schemas"]["InterestFormSubmittedDto"];
export type InterestFormSubmission =
  components["schemas"]["SubmitInterestFormDto"];

export const interestFormKeys = {
  settings: (chapterId: string | null) =>
    ["interest-form", chapterId, "settings"] as const,
  candidate: (chapterId: string | null, candidateId: string) =>
    ["interest-form", chapterId, "candidate", candidateId] as const,
  public: (slug: string, src: string | null) =>
    ["interest-form", "public", slug, src] as const,
};

/** The form's settings; the first read writes the form, closed. */
export function useInterestFormSettings(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: interestFormKeys.settings(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/rush/interest-form", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** One chapter's settings writes, which wait for each other. */
const writesOf = (chapterId: string | null) =>
  `interest-form:${chapterId ?? "none"}`;

/** What `useUpdateInterestForm`'s writes are found by. */
const UPDATE = "update";

/**
 * Every settings write answers the whole settings view, which replaces the
 * cached one, so a switch, the blurb and the QR list stay in step. They go
 * one at a time, in the order they were made, so neither the form nor the
 * cached view is ever put back to an earlier one by a write that lands late.
 */
function useSettingsWrite<V>(
  key: string,
  write: (
    client: ReturnType<typeof useFrappClient>,
    value: V,
    /** The view once the writes before this one have landed. */
    settings: InterestFormSettings | undefined,
  ) => Promise<InterestFormSettings>,
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["interest-form", key],
    scope: { id: writesOf(chapterId) },
    mutationFn: (value: V) =>
      write(
        client,
        value,
        queryClient.getQueryData(interestFormKeys.settings(chapterId)),
      ),
    onSuccess: (settings) => {
      queryClient.setQueryData(interestFormKeys.settings(chapterId), settings);
    },
  });
}

/**
 * A change to the form. One to its questions sends the whole list, so it says
 * what it does to the list as it is when its turn comes: made from the list on
 * screen, it would undo a change still on its way.
 */
export type InterestFormChange =
  | InterestFormUpdate
  | ((questions: readonly InterestFormQuestion[]) => InterestFormUpdate);

/** The form's questions; none for a chapter that has no form. */
const questionsOf = (
  settings: InterestFormSettings | undefined,
): InterestFormQuestion[] => settings?.form?.questions ?? [];

function bodyOf(
  change: InterestFormChange,
  settings: InterestFormSettings | undefined,
): InterestFormUpdate {
  if (typeof change !== "function") return change;
  // Sent as the whole list, it would empty a form that isn't held.
  if (!settings) throw new Error("The form's questions aren't read yet.");
  return change(questionsOf(settings));
}

/**
 * The form's questions with every change still on its way already made, so one
 * just added is in the list, and a second is made beside it.
 */
export function useInterestFormQuestions(
  settings: InterestFormSettings | undefined,
): InterestFormQuestion[] {
  const scope = writesOf(useActiveChapterId());
  const coming = useMutationState({
    filters: {
      mutationKey: ["interest-form", UPDATE],
      status: "pending",
      predicate: ({ options }) => options.scope?.id === scope,
    },
    select: ({ state }) => state.variables as InterestFormChange,
  });
  return coming.reduce((questions, change) => {
    try {
      const { questions: changed } =
        typeof change === "function" ? change(questions) : change;
      return changed ?? questions;
    } catch {
      // It can't be made to this list, and will say so when its turn comes.
      return questions;
    }
  }, questionsOf(settings));
}

/** Open or close, blurb, questions, the referrer question, contacts. */
export function useUpdateInterestForm() {
  return useSettingsWrite<InterestFormChange>(
    UPDATE,
    async (client, change, settings) => {
      const { data, error } = await client.PATCH("/v1/rush/interest-form", {
        body: bodyOf(change, settings),
      });
      if (error) throw error;
      return data;
    },
  );
}

export function useAddInterestFormLabel() {
  return useSettingsWrite<string>("add-label", async (client, label) => {
    const { data, error } = await client.POST("/v1/rush/interest-form/labels", {
      body: { label },
    });
    if (error) throw error;
    return data;
  });
}

export function useRemoveInterestFormLabel() {
  return useSettingsWrite<string>("remove-label", async (client, labelId) => {
    const { data, error } = await client.DELETE(
      "/v1/rush/interest-form/labels/{labelId}",
      { params: { path: { labelId } } },
    );
    if (error) throw error;
    return data;
  });
}

/** A new link; the old link and every printed QR code stop working. */
export function useReplaceInterestForm() {
  return useSettingsWrite<void>("replace", async (client) => {
    const { data, error } = await client.POST("/v1/rush/interest-form/replace");
    if (error) throw error;
    return data;
  });
}

/**
 * The page to print for one of the form's codes, null for the link with none
 * (`rush:view`): a PDF at a link good for an hour, made fresh each time.
 */
export function useSignUpPage() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["interest-form", "page"],
    mutationFn: async (labelId: string | null) => {
      const { data, error } = await client.POST("/v1/rush/interest-form/page", {
        body: { label_id: labelId },
      });
      if (error) throw error;
      return data.url;
    },
  });
}

/** A candidate's newest form submission (`rush:view`), or null. */
export function useCandidateForm(
  candidateId: string | null,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: interestFormKeys.candidate(chapterId, candidateId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/rush/candidates/{id}/form",
        { params: { path: { id: candidateId ?? "" } }, signal },
      );
      if (error) throw error;
      return data.submission;
    },
    enabled: (options?.enabled ?? true) && !!chapterId && !!candidateId,
  });
}

/**
 * What the chapter decides about a form prospect (`rush:add`, #5985): the
 * same person as a hand-added namesake or not, and the referrer the form
 * matched or not. A refusal the API words for members (`interest_form.*`)
 * is shown as sent.
 */

/** Reloads a prospect's form and the pipeline, resolving once both land. */
function useFormDecisionReload() {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return (candidateId: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: interestFormKeys.candidate(chapterId, candidateId),
      }),
      queryClient.invalidateQueries({
        queryKey: rushPipelineKeys.pipeline(chapterId),
      }),
    ]);
}

/**
 * What a decision's caller hears. `onRefused` runs before the reload takes
 * the stale ask off the screen: a `mutate` callback is dropped once the
 * component that asked has gone, so it would lose the message.
 */
type FormDecisionOptions = { onRefused?: (error: unknown) => void };

/**
 * Not them, Confirm: pending until the reload lands, so the answered ask
 * never shows live buttons a second tap could undo it with. A refusal
 * (someone answered first) reloads too, so the stale ask goes. Never sent
 * twice: a second try is refused for the answer the first one saved.
 */
function useCandidateFormDecision(
  key: string,
  write: (
    client: ReturnType<typeof useFrappClient>,
    candidateId: string,
  ) => Promise<{ error?: unknown }>,
  options?: FormDecisionOptions,
) {
  const client = useFrappClient();
  const reload = useFormDecisionReload();
  return useMutation({
    mutationKey: ["interest-form", "decide", key],
    mutationFn: async (candidateId: string) => {
      const { error } = await write(client, candidateId);
      if (error) throw forMembers(error);
    },
    retry: false,
    onError: (error) => options?.onRefused?.(error),
    onSettled: (_data, _error, candidateId) => reload(candidateId),
  });
}

/** An `interest_form.*` refusal keeps its sentence through `errorCopy`. */
function forMembers(error: unknown): unknown {
  const sentence = interestFormRefusal(error);
  return sentence ? new MemberFacingError(sentence, { cause: error }) : error;
}

/**
 * Same person: folds the form prospect into the hand-added one. `onLinked`
 * gets the one that remains, and runs even when the screen that asked has
 * closed meanwhile (a hook-level callback outlives its component). The gone
 * one's form is only marked stale, never read again: it would answer not
 * found. The remaining one's form, notes, contacts and votes gained what
 * moved. Never sent twice: a second try would find the form prospect gone
 * and call a merge that worked a failure.
 */
export function useLinkFormNamesake(
  options?: FormDecisionOptions & {
    onLinked?: (remainingId: string) => void;
  },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const reload = useFormDecisionReload();
  return useMutation({
    mutationKey: ["interest-form", "decide", "link-namesake"],
    mutationFn: async (candidateId: string) => {
      const { data, error } = await client.POST(
        "/v1/rush/candidates/{id}/form/namesake",
        { params: { path: { id: candidateId } } },
      );
      if (error) throw forMembers(error);
      return data.candidate_id;
    },
    retry: false,
    onSuccess: (remainingId, candidateId) => {
      // Answered at once: the remaining prospect opens before the list is
      // read again, and would ask about the one that's gone.
      queryClient.setQueryData<RushPipeline>(
        rushPipelineKeys.pipeline(chapterId),
        (pipeline) =>
          pipeline && {
            ...pipeline,
            candidates: pipeline.candidates.map((candidate) =>
              candidate.id === remainingId
                ? { ...candidate, possible_duplicate_id: null }
                : candidate,
            ),
          },
      );
      void queryClient.invalidateQueries({
        queryKey: interestFormKeys.candidate(chapterId, candidateId),
        refetchType: "none",
      });
      for (const queryKey of [
        interestFormKeys.candidate(chapterId, remainingId),
        rushPipelineKeys.notes(chapterId, remainingId),
        rushPipelineKeys.contacts(chapterId, remainingId),
        rushPipelineKeys.pipeline(chapterId),
        // The chat card's own read, for the votes that moved.
        rushKeys.detail(chapterId, remainingId),
      ]) {
        // Not awaited: the prospect that remains opens at once.
        void queryClient.invalidateQueries({ queryKey });
      }
      options?.onLinked?.(remainingId);
    },
    onError: (error, candidateId) => {
      options?.onRefused?.(error);
      return reload(candidateId);
    },
  });
}

/** Not them: stops offering the hand-added namesake. */
export function useDismissFormNamesake(options?: FormDecisionOptions) {
  return useCandidateFormDecision(
    "dismiss-namesake",
    (client, id) =>
      client.DELETE("/v1/rush/candidates/{id}/form/namesake", {
        params: { path: { id } },
      }),
    options,
  );
}

/** Confirms the member the "Who referred you?" answer names. */
export function useConfirmFormReferrer(options?: FormDecisionOptions) {
  return useCandidateFormDecision(
    "confirm-referrer",
    (client, id) =>
      client.POST("/v1/rush/candidates/{id}/form/referrer", {
        params: { path: { id } },
      }),
    options,
  );
}

/** Not that member: drops the match and keeps what they typed. */
export function useDismissFormReferrer(options?: FormDecisionOptions) {
  return useCandidateFormDecision(
    "dismiss-referrer",
    (client, id) =>
      client.DELETE("/v1/rush/candidates/{id}/form/referrer", {
        params: { path: { id } },
      }),
    options,
  );
}

// The public page -------------------------------------------------------------

/** The form's public fields, with no account. */
export function usePublicInterestForm(slug: string, src: string | null) {
  const client = useFrappClient();
  return useQuery({
    queryKey: interestFormKeys.public(slug, src),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/interest-forms/{slug}", {
        params: { path: { slug }, query: src ? { src } : {} },
        signal,
      });
      if (error) throw error;
      return data;
    },
    retry: false,
  });
}

export function useStartInterestFormCode(slug: string) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["interest-form", "code", slug],
    mutationFn: async (email: string) => {
      const { data, error } = await client.POST(
        "/v1/interest-forms/{slug}/code",
        { params: { path: { slug } }, body: { email } },
      );
      if (error) throw error;
      return data;
    },
  });
}

export function useVerifyInterestFormCode(slug: string) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["interest-form", "verify", slug],
    mutationFn: async (body: { email: string; code: string }) => {
      const { data, error } = await client.POST(
        "/v1/interest-forms/{slug}/verify",
        { params: { path: { slug } }, body },
      );
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Sends the form, spending the proof the code gave. Never sent twice: when an
 * answer is lost after the form landed, a second try is refused for the spent
 * proof and calls a form that went through a failure (#8445).
 */
export function useSubmitInterestForm(slug: string) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["interest-form", "submit", slug],
    mutationFn: async (body: InterestFormSubmission) => {
      const { data, error } = await client.POST(
        "/v1/interest-forms/{slug}/submissions",
        { params: { path: { slug } }, body },
      );
      if (error) throw error;
      return data;
    },
    retry: false,
  });
}

/**
 * What the form shows for a failed call. Every `interest_form.*` refusal's
 * message is one of `@repo/validation`'s interest-form sentences, written for
 * a PNM, so it is shown as sent; anything else goes through `errorCopy`, the
 * one map from a failed call to what a person reads.
 */
export function interestFormErrorCopy(
  error: unknown,
  fallback: string,
): string {
  return interestFormRefusal(error) ?? errorCopy(error, fallback);
}

/** An `interest_form.*` refusal's sentence, or null for anything else. */
function interestFormRefusal(error: unknown): string | null {
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (
      typeof code === "string" &&
      code.startsWith("interest_form.") &&
      typeof message === "string" &&
      message.trim()
    ) {
      return message;
    }
  }
  return null;
}

// The withdraw link ------------------------------------------------------------

export type InterestFormWithdrawalScope =
  components["schemas"]["InterestFormWithdrawDto"]["scope"];

/** What a "Withdraw or delete my info" link is for: the chapter. */
export function useInterestFormWithdrawalPreview(token: string | null) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["interest-form", "withdrawal", token],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.POST(
        "/v1/interest-forms/withdrawal/preview",
        { body: { token: token ?? "" }, signal },
      );
      if (error) throw error;
      return data;
    },
    enabled: !!token,
    retry: false,
    // The link is single-use: never refetch behind the person's back.
    staleTime: Infinity,
  });
}

/**
 * Withdraws from the chapter, or deletes everywhere. Spends the link, so it
 * is never sent twice, as the form above.
 */
export function useWithdrawInterestForm() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["interest-form", "withdraw"],
    mutationFn: async (body: {
      token: string;
      scope: InterestFormWithdrawalScope;
    }) => {
      const { error } = await client.POST("/v1/interest-forms/withdrawal", {
        body,
      });
      if (error) throw error;
    },
    retry: false,
  });
}
