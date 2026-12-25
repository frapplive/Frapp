import { useState } from "react";
import {
  onboardingProfileAnsweredProperties,
  tidyNamePart,
  type NameParts,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { useNameBoxes, type NamedAccount } from "./name-boxes";
import { useOwnNickname, useSetOwnNickname } from "./use-nickname";
import { useCurrentUser, useUpdateUser } from "./use-user";

/**
 * The step that asks who you are, on web and the phone alike: starting a
 * chapter, joining one, and a member whose name was never confirmed. It is the
 * same step for someone whose name is already theirs, with nothing to type.
 *
 * A screen holds it for as long as the flow runs, so what was typed is there
 * on the way back, and says itself when the name is saved: before the chapter
 * is made or joined, which is the name its members read.
 *
 * A subpath export (`@repo/hooks/use-name-step`), like `./founding`.
 */
export function useNameStep() {
  const account = useCurrentUser();
  const me = account.data as NamedAccount | undefined;
  const nicknames = useOwnNickname({ enabled: me !== undefined });
  // One that fails is waited for no longer: nothing is offered from it.
  const unsettled = nicknames.isLoading && nicknames.failureCount === 0;
  const boxes = useNameBoxes(
    me,
    unsettled ? undefined : (nicknames.data ?? null),
  );
  const updateUser = useUpdateUser();
  const keepNickname = useSetOwnNickname();
  // Whether there is a name to give, and a photo already, as the step opened:
  // saving the name locks it, and the boxes don't go as the button is pressed.
  const [opened, setOpened] = useState<{
    asks: boolean;
    start: NameParts;
    hadPhoto: boolean;
  } | null>(null);
  if (me && !opened) {
    setOpened({
      asks: !boxes.locked,
      start: boxes.start,
      hadPhoto: !!me.avatar_url,
    });
  }
  const start = opened?.start ?? boxes.start;

  const unread = account.isError && !me;
  return {
    ...boxes,
    /** Whether the account has been read, and what the step asks is settled. */
    known: me !== undefined && !unsettled,
    /** Whether the name is asked for, or already theirs. */
    asks: opened?.asks ?? true,
    ready: me !== undefined && boxes.ready,
    /** The photo the account has already. */
    photo: me?.avatar_url ?? null,
    failure: unread
      ? {
          line: failureLine(account.error, "Couldn't load your account"),
          retry: true,
        }
      : boxes.failure,
    /** Reads the account again, when that is what failed. */
    readAgain: unread ? () => void account.refetch() : null,
    save: (onFailed?: (cause: unknown) => void) =>
      boxes.save(updateUser.mutateAsync, keepNickname.mutateAsync, onFailed),
    /** What the member funnel is told once they are in: never the name. */
    answered: (hasPhoto: boolean) =>
      onboardingProfileAnsweredProperties({
        hadPhoto: opened?.hadPhoto === true,
        hasPhoto: hasPhoto || opened?.hadPhoto === true,
        hadName: Boolean(start.first || start.last),
        nameChanged:
          tidyNamePart(boxes.name.first) !== tidyNamePart(start.first) ||
          tidyNamePart(boxes.name.last) !== tidyNamePart(start.last),
      }),
  };
}

export type NameStepState = ReturnType<typeof useNameStep>;
