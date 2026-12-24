"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { SCHOOL_SEARCH_MIN_LENGTH } from "@repo/validation";
import { errorCopy, sentRefusalOf } from "./error-copy";
import { useFrappClient } from "./use-frapp-client";

/** A school as search and the caller's own list show it (#5929). */
export type SchoolSummary = components["schemas"]["SchoolSummaryDto"];
/** One of the caller's schools: where they proved a school address. */
export type MySchool = components["schemas"]["MySchoolDto"];
/** A code that went out. */
export type SentSchoolCode = components["schemas"]["SentSchoolCodeDto"];

export { SCHOOL_SEARCH_MIN_LENGTH } from "@repo/validation";

const MINE_KEY = ["schools", "mine"] as const;

/** Schools by name, short name or another name, best match first. */
export function useSchoolSearch(
  query: string,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const q = query.trim();
  return useQuery({
    queryKey: ["schools", "search", q],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/schools", {
        signal,
        params: { query: { q } },
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: (options?.enabled ?? true) && q.length >= SCHOOL_SEARCH_MIN_LENGTH,
    staleTime: 60_000,
  });
}

/** The caller's verified schools; empty for someone who hasn't verified. */
export function useMySchools(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/schools/mine", { signal });
      if (error) throw error;
      return data ?? [];
    },
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
  });
}

/**
 * The live chapters at the caller's school, for Find your chapter (#7767):
 * where they verified a school address, or else the school their email's
 * domain belongs to. Empty when no school is found. Under `MINE_KEY`, so a
 * newly verified school refreshes it.
 */
export function useMySchoolChapters(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    queryKey: [...MINE_KEY, "chapters"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/schools/mine/chapters", {
        signal,
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: options?.enabled ?? true,
    // The page hides the group on a failure; nothing to retry for.
    retry: false,
    staleTime: 60_000,
  });
}

/** The schools an email's domain is: one, campuses that share it, or none. */
export function schoolsForDomainQuery(
  client: ReturnType<typeof useFrappClient>,
  domain: string,
) {
  return queryOptions({
    queryKey: ["schools", "by-domain", domain],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/schools/by-domain", {
        signal,
        params: { query: { domain } },
      });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });
}

/**
 * Proves a school with the address the caller signed in with, which was
 * confirmed already: no code.
 */
export function useProveSchoolBySignIn() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const record = recordAs("sign-in");
  return useMutation({
    mutationKey: ["schools.verification.sign-in"],
    mutationFn: async (schoolId: string) => {
      const { data, error } = await client.POST(
        "/v1/schools/{schoolId}/verification/sign-in",
        { params: { path: { schoolId } } },
      );
      if (error) throw error;
      return data as MySchool;
    },
    onSuccess: () => {
      record(true);
      void queryClient.invalidateQueries({ queryKey: MINE_KEY });
    },
    onError: () => record(false),
  });
}

const recordAs = (action: "send" | "confirm" | "sign-in") => (ok: boolean) =>
  captureUiEvent("school-email", { action, ok });

/** Emails a six-digit code to the caller's school address. */
export function useStartSchoolVerification() {
  const client = useFrappClient();
  const record = recordAs("send");
  return useMutation({
    mutationKey: ["schools.verification.start"],
    mutationFn: async ({
      schoolId,
      email,
    }: {
      schoolId: string;
      email: string;
    }) => {
      const { data, error } = await client.POST(
        "/v1/schools/{schoolId}/verification",
        { params: { path: { schoolId } }, body: { email } },
      );
      if (error) throw error;
      return data as SentSchoolCode;
    },
    onSuccess: () => record(true),
    onError: () => record(false),
  });
}

/** Checks the code; on success the caller is a member of the school. */
export function useConfirmSchoolVerification() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const record = recordAs("confirm");
  return useMutation({
    mutationKey: ["schools.verification.confirm"],
    mutationFn: async ({
      schoolId,
      code,
    }: {
      schoolId: string;
      code: string;
    }) => {
      const { data, error } = await client.POST(
        "/v1/schools/{schoolId}/verification/confirm",
        { params: { path: { schoolId } }, body: { code } },
      );
      if (error) throw error;
      return data as MySchool;
    },
    onSuccess: () => {
      record(true);
      void queryClient.invalidateQueries({ queryKey: MINE_KEY });
    },
    onError: () => record(false),
  });
}

/**
 * What a school step shows for a failed send or check. Every `school.*`
 * refusal's message is one of `@repo/validation`'s school sentences, written
 * for members (`SCHOOL_REFUSAL_COPY`, `schoolWrongDomainLine`, the ceilings'
 * wait), so it is shown as sent; its 429s say how long to wait, which the
 * generic status copy can't. Anything else goes through `errorCopy`, the one
 * map from a failed call to what a member reads (a dropped connection, a
 * busy server, a lapsed session, the global throttle), with the step's own
 * `fallback` for what that map leaves to the screen.
 */
export function schoolStepErrorCopy(error: unknown, fallback: string): string {
  return sentRefusalOf(error, "school.") ?? errorCopy(error, fallback);
}
