import { useState } from "react";
import type { ActionFailure } from "./use-failure-line";
import {
  isAnotherName,
  isDisplayNameLocked,
  NICKNAME_COPY,
  oldNameToKeep,
  realNamePartLine,
  realNamePartProblem,
  realNameReady,
  realNameStart,
  REAL_NAME_COPY,
  tidyNamePart,
  type NameParts,
} from "@repo/validation";
import { actionFailure } from "./use-failure-line";

/** What the name step reads of an account. */
export type NamedAccount = {
  id?: string;
  email?: string | null;
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  name_confirmed_at?: string | null;
  display_name_locked?: boolean;
  avatar_url?: string | null;
};

const PARTS: readonly (keyof NameParts)[] = ["first", "last"];

/**
 * The two boxes a member types their real first and last name in (#8209), one
 * rule for web and the phone: they start from the account's own name
 * (`realNameStart`); a locked name isn't asked for; the step is `ready` once
 * both parts are a name (`realNameReady`); a part's line shows once the member
 * has left its box; and `save` sends both parts every time, changed or not,
 * since that is what confirms the name. Called before the account has answered
 * too (hooks can't wait), when it reads as an empty, unlocked name.
 */
export function useNameBoxes(
  me: NamedAccount | undefined,
  /**
   * The chapter's nicknames as `useOwnNickname` reads them (#8231): whether
   * they show, and the member's own. Null where there are none to read, and
   * absent until that is known.
   */
  nicknames?: { enabled: boolean; nickname: string | null } | null,
) {
  const [draft, setDraft] = useState<NameParts | null>(null);
  const [left, setLeft] = useState<Record<keyof NameParts, boolean>>({
    first: false,
    last: false,
  });
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [keep, setKeep] = useState(true);
  const [old, setOld] = useState<string | null>();

  const locked = isDisplayNameLocked(me);
  const start = realNameStart(me ?? {});
  const name = locked ? start : (draft ?? start);
  const ready = locked || realNameReady(name);
  // The old name a member chose, offered as their nickname (Paul's pick
  // 2026-12-17), once, where the chapter shows nicknames and they have none.
  // Settled as the boxes open, so nothing under them comes or goes after that.
  if (me && nicknames !== undefined && old === undefined) {
    setOld(
      !locked && nicknames?.enabled === true && !nicknames.nickname
        ? oldNameToKeep(me)
        : null,
    );
  }
  const offered = !!old && isAnotherName(old, name);
  const unfinished = PARTS.find((part) => realNamePartProblem(name[part]));

  return {
    locked,
    start,
    name,
    ready,
    /** The first box that isn't a name yet, to go to; null once both are. */
    unfinished: locked ? null : (unfinished ?? null),
    /** The whole name, as it is typed so far. */
    shown: [name.first, name.last].map(tidyNamePart).join(" ").trim(),
    /** Why the last save failed, for the error toast. */
    failure,
    /**
     * The offer to keep the old name as a nickname, ticked to start; `null`
     * when there is none to keep. It is `offered` once a different name is
     * typed, and a screen keeps its place until then: the boxes over it never
     * move as they are typed in.
     */
    keepOld: old
      ? {
          label: NICKNAME_COPY.keepOld(old),
          offered,
          checked: keep,
          set: setKeep,
        }
      : null,
    type(part: keyof NameParts, value: string) {
      setDraft({ ...name, [part]: value });
      setFailure(null);
    },
    leaveBox(part: keyof NameParts) {
      setLeft((was) => ({ ...was, [part]: true }));
    },
    /** The line under a part's box, or null while there is nothing to say. */
    lineFor(part: keyof NameParts): string | null {
      if (locked || !left[part]) return null;
      return realNamePartLine(realNamePartProblem(name[part]));
    },
    /**
     * Saves the name; false, with `failure` set, when the save failed.
     * Then, when the member kept the offer, saves the old name as their
     * nickname through `keepAs`. If that fails they stay here once, told so
     * with the offer unticked, so the next Continue goes on without it: the
     * name is saved, and the offer won't come back. `onFailed` has the cause of
     * either, for a funnel's reason.
     */
    async save(
      send: (body: {
        first_name: string;
        last_name: string;
      }) => Promise<unknown>,
      keepAs?: (nickname: string) => Promise<unknown>,
      onFailed?: (cause: unknown) => void,
    ): Promise<boolean> {
      if (locked) return true;
      setFailure(null);
      try {
        await send({
          first_name: tidyNamePart(name.first),
          last_name: tidyNamePart(name.last),
        });
      } catch (error) {
        setFailure(actionFailure(error, REAL_NAME_COPY.saveFailed));
        onFailed?.(error);
        return false;
      }
      if (old && offered && keep && keepAs) {
        try {
          await keepAs(old);
        } catch (error) {
          setKeep(false);
          setFailure({ line: NICKNAME_COPY.keepFailed, retry: false });
          onFailed?.(error);
          return false;
        }
      }
      return true;
    },
  };
}
