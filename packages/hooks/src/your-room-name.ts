import { useState } from "react";
import {
  isDisplayNameLocked,
  JOIN_WORDS,
  realNamePartLine,
  realNamePartProblem,
  realNameReady,
  realNameStart,
  REAL_NAME_COPY,
  tidyNamePart,
  type NameParts,
} from "@repo/validation";

/** The account fields Your room reads. */
export type YourRoomAccount = {
  id?: string;
  email?: string | null;
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  name_confirmed_at?: string | null;
  display_name_locked?: boolean;
  avatar_url?: string | null;
};

/**
 * Your room's real first and last name (#8209), one rule for the web's
 * dialog and the phone's screen: the boxes start from the account's own
 * name, else the offered one (`realNameStart`); a locked name shows
 * read-only; Continue is ready once both parts are a name
 * (`realNameReady`); a part's line shows once the member has left its box
 * (P4.5); and `save` sends both parts every time, changed or not, through
 * the screen's `useUpdateUser`, since that is what confirms the name. Called before the account has answered
 * too (hooks can't wait), when it reads as an empty, unlocked name.
 */
export function useYourRoomName(
  me: YourRoomAccount | undefined,
  offered: NameParts | null,
) {
  const [draft, setDraft] = useState<NameParts | null>(null);
  const [left, setLeft] = useState<Record<keyof NameParts, boolean>>({
    first: false,
    last: false,
  });
  const [saveError, setSaveError] = useState<string | null>(null);

  const locked = isDisplayNameLocked(me);
  const start = realNameStart(me ?? {}, offered);
  const name = locked ? start : (draft ?? start);
  const ready = locked || realNameReady(name);

  return {
    locked,
    start,
    name,
    ready,
    /** The name as the room's face reads it. */
    shown: [name.first, name.last].map(tidyNamePart).join(" ").trim(),
    saveError,
    type(part: keyof NameParts, value: string) {
      setDraft({ ...name, [part]: value });
      setSaveError(null);
    },
    leaveBox(part: keyof NameParts) {
      setLeft((was) => ({ ...was, [part]: true }));
    },
    /** The line under a part's box, or null while there is nothing to say. */
    lineFor(part: keyof NameParts): string | null {
      if (locked || !left[part]) return null;
      return realNamePartLine(realNamePartProblem(name[part]));
    },
    /** Saves the name; false, with `saveError` set, when the save failed. */
    async save(
      send: (body: {
        first_name: string;
        last_name: string;
      }) => Promise<unknown>,
    ): Promise<boolean> {
      if (locked) return true;
      try {
        await send({
          first_name: tidyNamePart(name.first),
          last_name: tidyNamePart(name.last),
        });
        return true;
      } catch {
        setSaveError(REAL_NAME_COPY.saveFailed);
        return false;
      }
    },
  };
}

/** The member's own class in `useHouse`'s answer, as Your room shows it. */
export function yourRoomClass(
  house:
    | {
        viewer_member_id?: string | null;
        members: readonly { id: string; pledge_class_id?: string | null }[];
        classes: readonly { id: string; name: string }[];
      }
    | undefined,
): string | null {
  const viewer = house?.viewer_member_id;
  const mine = viewer
    ? house?.members.find((member) => member.id === viewer)
    : undefined;
  return (
    house?.classes.find((klass) => klass.id === mine?.pledge_class_id)?.name ??
    null
  );
}

/**
 * The line under your name on Your room: your class, or who sets it until
 * an officer has (Paul, 2026-12-18); nothing while the house is still read,
 * so the room never says "an officer sets it" to someone who has a class.
 */
export function yourRoomClassLine(
  house: Parameters<typeof yourRoomClass>[0],
): string | null {
  if (!house) return null;
  return yourRoomClass(house) ?? JOIN_WORDS.classSetBy;
}
