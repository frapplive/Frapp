"use client";

import { failureLine } from "./error-copy";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  COUNCIL_PROFILES,
  COUNCIL_SCHOOL_UNVERIFIED_CODE,
  COUNCIL_TITLE_TAKEN_CODE,
  COUNCIL_TYPE_TAKEN_CODE,
  isCouncilType,
} from "@repo/validation";
import { markLegalAcceptanceRecorded } from "./legal-acceptance";
import { useFrappClient, type FrappClient } from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** `POST /v1/councils`' body (#5933). */
export type CreateCouncilInput = components["schemas"]["CreateCouncilDto"];
/** The new council, for the switcher. */
type CreatedCouncil = components["schemas"]["CreatedCouncilDto"];
/** The active council's own profile (`GET /v1/council`). */
export type CouncilProfile = components["schemas"]["CouncilProfileDto"];

/**
 * Starts a council at a school where the caller verified a school email
 * (`school-layer.md` § 5.3). The founder holds Council admin and the title
 * they picked; the caller then makes it their active tenant, as a new
 * chapter's founder does.
 */
export function useCreateCouncil() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["councils", "create"],
    mutationFn: async (body: CreateCouncilInput) => {
      const { data, error } = await client.POST("/v1/councils", { body });
      if (error) throw error;
      return data as CreatedCouncil;
    },
    onSuccess: () => {
      // The form's checkbox is also the founder's own acceptance, as the
      // chapter wizard's is (#2302).
      markLegalAcceptanceRecorded(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["chapters"] });
    },
  });
}

/** One of a school's councils, and where the caller stands with it (#8757). */
export type SchoolCouncil = components["schemas"]["SchoolCouncilDto"];

const schoolCouncilsKey = (schoolId: string | null) =>
  ["schools", schoolId, "councils"] as const;

/** The councils already at a school where the caller is verified. */
export function useSchoolCouncils(schoolId: string | null) {
  const client = useFrappClient();
  return useQuery({
    queryKey: schoolCouncilsKey(schoolId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/schools/{schoolId}/councils",
        { signal, params: { path: { schoolId: schoolId! } } },
      );
      if (error) throw error;
      return data;
    },
    enabled: schoolId !== null,
  });
}

/**
 * Asks to join one of them, which agrees to the Terms (the line under the
 * councils says so), as a yes makes them a member with nothing more to press.
 * The row reads "Asked" once it's sent, and again from the server, which
 * answers the same whatever the council did with it.
 */
export function useAskToJoinCouncil(schoolId: string | null) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["councils", "ask"],
    mutationFn: async (councilId: string) => {
      const { error } = await client.POST(
        "/v1/schools/{schoolId}/councils/{councilId}/join-requests",
        {
          params: { path: { schoolId: schoolId!, councilId } },
          body: { accept_terms_privacy: true },
        },
      );
      if (error) throw error;
    },
    onSuccess: (_, councilId) => {
      markLegalAcceptanceRecorded(queryClient);
      queryClient.setQueryData<SchoolCouncil[]>(
        schoolCouncilsKey(schoolId),
        (rows) =>
          rows?.map((row) =>
            row.id === councilId ? { ...row, standing: "asked" } : row,
          ),
      );
    },
  });
}

/** The read useCouncil makes, for a screen that loads it ahead. */
export function councilQuery(
  client: FrappClient,
  councilId: string | null | undefined,
) {
  return queryOptions({
    queryKey: ["council", councilId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council", { signal });
      if (error) throw error;
      return data as CouncilProfile;
    },
    staleTime: 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/** The active council's type, model, verification and school. */
export function useCouncil(
  councilId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  return useQuery({
    ...councilQuery(client, councilId),
    enabled: (options?.enabled ?? true) && !!councilId,
  });
}

/**
 * What a council is, as its pages name it (#7695): its type's name and its
 * school, from the council's own read, else the space's row while that read
 * is out. The council's profile says both from here, and its Chapters the
 * school alone (#8570), on web and the phone.
 */
export function councilIdentity(
  council:
    { council_type?: unknown; school?: { name?: string } | null } | undefined,
  space: { council_type?: unknown; university?: string | null } | undefined,
): { typeName: string | null; school: string | null } {
  const type = council?.council_type ?? space?.council_type;
  return {
    typeName: isCouncilType(type) ? COUNCIL_PROFILES[type].label : null,
    school: council?.school?.name || space?.university || null,
  };
}

/**
 * What the sign-up shows for a failed create. The council
 * refusals carry the API's own sentence, written for members; anything else
 * goes through `errorCopy` with the form's `fallback`.
 */
export function councilStepErrorCopy(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (
      (code === COUNCIL_TYPE_TAKEN_CODE ||
        code === COUNCIL_SCHOOL_UNVERIFIED_CODE ||
        code === COUNCIL_TITLE_TAKEN_CODE) &&
      typeof message === "string" &&
      message.trim()
    ) {
      return message;
    }
  }
  return failureLine(error, fallback);
}
