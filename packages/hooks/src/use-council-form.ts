"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import {
  INTEREST_FORM_LABELS_MAX,
  INTEREST_FORM_REFUSAL,
} from "@repo/validation";
import {
  COUNCIL_FORM_WORDS as WORDS,
  councilFormPlaces,
  type CouncilFormSettings,
} from "./council-form";
import { useCouncilMasterList } from "./use-council-recruitment";
import { failureLine } from "./error-copy";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useFieldFailure, type Tell } from "./use-failure-line";
import { interestFormErrorCopy } from "./use-interest-form";

const councilFormKey = (councilId: string | null) =>
  ["council-form", councilId] as const;

/** The form's link, codes and standing; the first read makes the form. */
function useCouncilFormSettings(enabled: boolean) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: councilFormKey(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/recruitment/form", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: enabled && !!councilId,
  });
}

/** Every write answers the whole view, which replaces the one held. */
function useCouncilFormWrite<V>(
  key: string,
  write: (
    client: ReturnType<typeof useFrappClient>,
    value: V,
  ) => Promise<{ data?: CouncilFormSettings; error?: unknown }>,
) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["council-form", key],
    mutationFn: async (value: V) => {
      const { data, error } = await write(client, value);
      if (error || !data) throw error;
      return data;
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(councilFormKey(councilId), settings);
      void queryClient.invalidateQueries({ queryKey: ["setup-checklist"] });
    },
  });
}

/**
 * The council's form page, on web and phone: which link the QR code shows,
 * the count beside each place, and what `council:recruitment_manage` changes.
 * Everyone who can open Recruitment can hold up a code. The counts are the
 * season's that matters now, whichever one the list was left on: the code
 * held up signs people up for that one.
 */
export function useCouncilFormPage({
  allowed,
  manage,
  tell,
}: {
  allowed: boolean;
  manage: boolean;
  tell: Tell;
}) {
  const query = useCouncilFormSettings(allowed);
  const settings = query.data;
  const list = useCouncilMasterList(null, { enabled: allowed });
  const candidates = list.data?.candidates;
  const [picked, setPicked] = useState("");
  const places = useMemo(
    () => (settings ? councilFormPlaces(settings, candidates ?? []) : []),
    [settings, candidates],
  );
  const update = useCouncilFormWrite<boolean>("open", (client, is_open) =>
    client.PATCH("/v1/council/recruitment/form", { body: { is_open } }),
  );
  const remove = useCouncilFormWrite<string>("remove-code", (client, labelId) =>
    client.DELETE("/v1/council/recruitment/form/labels/{labelId}", {
      params: { path: { labelId } },
    }),
  );
  const replace = useCouncilFormWrite<void>("replace", (client) =>
    client.POST("/v1/council/recruitment/form/replace"),
  );
  const said = (line: string) => (error: unknown) =>
    tell(failureLine(error, line), "failed");
  // A code removed here or elsewhere falls back to the plain link.
  const shown =
    places.find((place) => place.key === picked && place.path !== null) ??
    places.find((place) => place.key === "");
  return {
    query,
    settings,
    places,
    /** People on the list, or `null` until it is read. */
    total: candidates
      ? places.reduce((sum, place) => sum + place.count, 0)
      : null,
    /** The list didn't load, so no place has a count. */
    notCounted: list.isError && !candidates,
    /** The place whose link the QR code carries. */
    shown: shown?.path ? { name: shown.name, path: shown.path } : null,
    shownKey: shown?.key ?? "",
    show: setPicked,
    manage,
    canAddCode:
      manage && (settings?.labels.length ?? 0) < INTEREST_FORM_LABELS_MAX,
    changing: update.isPending,
    setOpen: (open: boolean) => {
      if (update.isPending) return;
      update.mutate(open, {
        onError: said(open ? WORDS.failed.start : WORDS.failed.stop),
      });
    },
    removeCode: (id: string) =>
      remove.mutate(id, { onError: said(WORDS.failed.removeCode) }),
    replacing: replace.isPending,
    replaceLink: (onDone: () => void) =>
      replace.mutate(undefined, {
        onSuccess: onDone,
        onError: said(WORDS.failed.replace),
      }),
  };
}

/** New code: one name, which the API folds into the link. */
export function useNewCouncilCode(onAdded: (id: string | null) => void) {
  const councilId = useActiveChapterId();
  const queryClient = useQueryClient();
  const [place, setPlace] = useState("");
  const { error: problem, failure, say, clear } = useFieldFailure();
  const add = useCouncilFormWrite<string>("add-code", (client, label) =>
    client.POST("/v1/council/recruitment/form/labels", { body: { label } }),
  );
  const typed = place.trim();
  return {
    place,
    set: (next: string) => {
      clear();
      setPlace(next);
    },
    problem,
    failure,
    unmet: typed ? null : WORDS.newCodeField,
    pending: add.isPending,
    save: () => {
      if (!typed || add.isPending) return;
      clear();
      const before = new Set(
        queryClient
          .getQueryData<CouncilFormSettings>(councilFormKey(councilId))
          ?.labels.map((code) => code.id),
      );
      add.mutate(typed, {
        // Its own code shows next: making it is asking for it.
        onSuccess: (settings) =>
          onAdded(
            settings.labels.find((code) => !before.has(code.id))?.id ?? null,
          ),
        onError: (error) =>
          say(
            error,
            // The refusal names the code as the link folds it.
            codeOf(error) === INTEREST_FORM_REFUSAL.labelExists
              ? WORDS.codeTaken(typed)
              : interestFormErrorCopy(error, WORDS.failed.addCode),
            WORDS.failed.addCode,
          ),
      });
    },
  };
}
