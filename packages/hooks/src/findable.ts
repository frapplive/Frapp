"use client";

import { useState } from "react";
import {
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { statusOf, throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import { BETWEEN_WORDS, SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { failureLine, MemberFacingError } from "./error-copy";
import { useFailedRead } from "./first-try";
import { OTHER_CHAPTERS_KEY } from "./other-chapters";
import type { Failed } from "./other-chapters-view";
import { useSharedConversations } from "./shared-conversations";
import {
  invalidateSharedConversations,
  type SharedConversations,
} from "./shared-conversations-cache";
import { useServesChapterFeatures } from "./tenant-kind";
import type { Tell } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import type { SettingSwitch, SettingSwitchCopy } from "./use-notifications";

const SAVE_KEY = ["other-chapters", "findable"] as const;

/** A press, and the chapter it was made in. */
type Change = { on: boolean; from: string | null };

type Setting = components["schemas"]["FindableDto"];

/** Off, and offered to nobody. */
const NOT_OFFERED: Setting = { on: false, schools: [], officer: false };

/** The switch as Settings draws it. */
export type FindableSwitch = {
  copy: SettingSwitchCopy;
  /** What is true of an officer whatever the switch says. */
  note: string | null;
  setting: SettingSwitch;
};

/** What the section draws: the switch, or that it couldn't be read. */
export type Findable = FindableSwitch | { failed: Failed };

/** What it says of someone. */
export const findableWords = ({
  schools,
  officer,
}: Omit<Setting, "on">): Omit<FindableSwitch, "setting"> => ({
  copy: {
    label: BETWEEN_WORDS.letFind(schools),
    description: BETWEEN_WORDS.theySee(schools, officer),
  },
  note: officer ? BETWEEN_WORDS.alreadyFound : null,
});

/** The list as it stands. A chapter opened since has another under its key. */
const listOf = (queryClient: QueryClient) =>
  queryClient.getQueryCache().find<SharedConversations>({
    queryKey: SHARED_CONVERSATIONS_KEY,
    exact: true,
  });

/**
 * The switch that lets people at other chapters find the member
 * (`spec/behavior/chat/between-chapters.md`), as Settings draws it: `null`
 * while it isn't offered, or is being read. It rides on the list between
 * chapters, which is read again on every new message, so a save on its way says
 * what is drawn until it has answered. `tell` is the app's `tellAs`.
 */
export function useFindable(tell: Tell): Findable | null {
  const client = useFrappClient();
  const from = useActiveChapterId();
  const queryClient = useQueryClient();
  const forChapter = useServesChapterFeatures();
  const list = useSharedConversations();
  const failure = useFailedRead(list);
  // Where it was pressed since the page opened. It stays there, or turning off
  // one that is no longer offered would take it from under the press.
  const [pressedIn, setPressedIn] = useState<string | null>();
  const { mutate } = useMutation({
    mutationKey: SAVE_KEY,
    // A retry goes out with whichever chapter is open by then, so it is named.
    mutationFn: async ({ on, from: chapterId }: Change) => {
      const result = await client.PUT("/v1/other-chapters/me", {
        body: { on },
        headers: chapterId ? { "x-chapter-id": chapterId } : undefined,
      });
      throwUnlessOk(result);
      return result.data!.findable;
    },
    onMutate: () => ({ list: listOf(queryClient) }),
    onSuccess: async (answer, _, { list: before }) => {
      if (listOf(queryClient) !== before) return;
      // A read already out would put back what was true before.
      await queryClient.cancelQueries({
        queryKey: SHARED_CONVERSATIONS_KEY,
        exact: true,
      });
      queryClient.setQueryData<SharedConversations>(
        SHARED_CONVERSATIONS_KEY,
        (held) => held && { ...held, findable: answer },
      );
    },
    // Here and not on `mutate`, which says nothing once the page is left.
    onError: (error) =>
      tell(
        failureLine(
          statusOf(error) === 404
            ? new MemberFacingError(BETWEEN_WORDS.findableRefused)
            : error,
          BETWEEN_WORDS.findableFailed,
        ),
        "failed",
      ),
    onSettled: (_, __, { from: chapterId }) => {
      void invalidateSharedConversations(queryClient);
      // Who they can find changes with who can find them. What isn't on screen
      // goes whole: a card kept from before would still offer Message.
      const queryKey = [...OTHER_CHAPTERS_KEY, chapterId];
      queryClient.removeQueries({ queryKey, type: "inactive" });
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  // Every save on its way, so leaving the page and coming back shows it too.
  const saving = useMutationState({
    filters: { mutationKey: SAVE_KEY, status: "pending" },
    select: ({ state }) => state.variables as Change,
  }).find((change) => change.from === from);
  if (failure) {
    return forChapter
      ? { failed: { title: BETWEEN_WORDS.findableLoadFailed, ...failure } }
      : null;
  }
  const findable =
    list.data &&
    (list.data.findable ?? (pressedIn === from ? NOT_OFFERED : null));
  if (!findable) return null;
  return {
    ...findableWords(findable),
    setting: {
      enabled: saving?.on ?? findable.on,
      ready: true,
      loading: false,
      setEnabled: (next) => {
        setPressedIn(from);
        mutate({ on: next, from });
      },
      pending: saving !== undefined,
    },
  };
}
