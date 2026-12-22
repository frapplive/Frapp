import { useEffect, useRef } from "react";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import { grantsSameRoles } from "./invite-role-choices";
import {
  NothingToCopy,
  type CopyShown,
  type CopyState,
} from "./use-copy-state";
import type { useChapterLinks, useCreateChapterLink } from "./use-invites";

type LinksRead = ReturnType<typeof useChapterLinks>;

/** The roles an invite joins with: the API's `role` and `extra_roles`. */
export type InviteLinkRoles = { role: string; extraRoles: readonly string[] };

/** One key per set of roles, for the copy state and the stale check. */
const keyOf = (pick: InviteLinkRoles) =>
  [pick.role, ...[...pick.extraRoles].sort()].join("\n");

/**
 * The invite's link row, on web and the phone alike (#8554): the live link
 * that gives exactly the roles picked (#8315), and the row's one button. The
 * button copies the link, or makes one and copies it in the same press, and
 * says itself how that went.
 *
 * - Making a link turns off the live link for the very same roles, which may
 *   already be posted somewhere (a link for any other roles stays live). So
 *   Make a link waits until the links are read, and a read that failed
 *   offers Try again in its place.
 * - A link that arrives after the invite was closed, or after other roles
 *   were picked, is not copied: the row no longer shows what was asked for.
 */
export function useInviteLink({
  open,
  pick,
  read,
  create,
  copying,
  mint,
  onMakeFailed,
}: {
  open: boolean;
  /** The roles the invite is set to; null while there is no role to send. */
  pick: InviteLinkRoles | null;
  read: Pick<LinksRead, "data" | "isError" | "isFetching" | "refetch">;
  create: Pick<
    ReturnType<typeof useCreateChapterLink>,
    "mutateAsync" | "isPending"
  >;
  copying: CopyState;
  /** Each app's join address for a token. Throws where it can't make one. */
  mint: (token: string) => string;
  onMakeFailed: (error: unknown) => void;
}) {
  const key = pick ? keyOf(pick) : null;
  const now = useRef({ open, key });
  useEffect(() => {
    now.current = { open, key };
  }, [open, key]);

  const link =
    (pick &&
      read.data?.links.find(
        (entry) =>
          entry.status === "pending" &&
          grantsSameRoles(
            { role: entry.role, extraRoles: entry.extraRoles ?? [] },
            pick,
          ),
      )) ??
    null;
  const unread = read.data === undefined;
  const failed = unread && read.isError;

  const make = (at: InviteLinkRoles) => {
    const atKey = keyOf(at);
    void copying.copy(
      atKey,
      async () => {
        const made = await create
          .mutateAsync({ role: at.role, extraRoles: [...at.extraRoles] })
          .catch((error) => {
            onMakeFailed(error);
            throw new NothingToCopy();
          });
        if (!now.current.open || now.current.key !== atKey)
          throw new NothingToCopy();
        return mint(made.token);
      },
      "Make a link",
    );
  };

  const button: {
    label: string;
    shown: CopyShown | null;
    pending: boolean;
    unmet: string | null;
    press: () => void;
  } = {
    label: link ? WORDS.copyLink : failed ? WORDS.tryAgain : WORDS.makeLink,
    shown: key ? copying.shownFor(key) : null,
    pending: create.isPending || (unread && (!failed || read.isFetching)),
    unmet: pick ? null : WORDS.pickRoleFirst,
    press: () => {
      if (failed) void read.refetch();
      else if (link && key)
        void copying.copy(key, () => mint(link.token), "Copy link");
      else if (pick && !unread) make(pick);
    },
  };
  return { link, failed, button };
}
