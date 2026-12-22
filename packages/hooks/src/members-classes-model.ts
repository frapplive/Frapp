import { failureLine } from "./error-copy";
import { useMemo } from "react";
import { CLASS_MENTION_COPY, memberCountLabel } from "@repo/validation";
import { classMemberCounts, type ClassMember } from "./pledge-class-roster";
import type { Mutation } from "./screen-model-deps";
import type { Tell } from "./use-failure-line";
import { pledgeClassGroup } from "./use-groups";

/*
 * Members and invites › Pledge class (3F6, #7448; #6529): the rules both
 * apps' pages draw, web's `apps/web/frapp/settings/members-classes.tsx`
 * and the phone's `apps/mobile/frapp/settings/members-classes.tsx`. Since
 * #6529 the classes and the order live in the Directory's order view, so
 * the page keeps each class's member count and @mention switch (#6317).
 * Each app hands in its mutation and its toast, and keeps only the drawing.
 */

/**
 * Each class's member count, once the roster is read, and its @mention
 * switch: the group behind it (only a class with members has one,
 * `pledgeClassGroup`), and a flip saved at once, a failure said in a toast.
 */
export function usePledgeClassMentions<
  G extends {
    id: string;
    kind: string;
    member_ids: readonly string[];
    pledge_class_id?: string | null;
    mentionable: boolean;
  },
>({
  members,
  groups,
  setMentionable,
  say,
}: {
  members: readonly ClassMember[] | undefined;
  groups: readonly G[] | null | undefined;
  setMentionable: Mutation<{ id: string; mentionable: boolean }>;
  say: Tell;
}) {
  const counts = useMemo(() => classMemberCounts(members ?? []), [members]);
  return {
    /** A class's member count, once the roster is read. */
    countLabel: (id: string) =>
      members ? memberCountLabel(counts.get(id) ?? 0) : undefined,
    /** The class's group, or `undefined` while it has none (no switch). */
    mentionOf: (id: string) => pledgeClassGroup(groups, id),
    mentionPending: setMentionable.isPending,
    setMention: (groupId: string, on: boolean) => {
      setMentionable
        .mutateAsync({ id: groupId, mentionable: on })
        .catch((error: unknown) =>
          say(failureLine(error, CLASS_MENTION_COPY.saveFailed), "failed"),
        );
    },
  };
}
