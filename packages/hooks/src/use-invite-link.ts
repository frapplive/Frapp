import { useEffect, useRef, useState } from "react";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import {
  NothingToCopy,
  type CopyShown,
  type CopyState,
} from "./use-copy-state";
import type { RushInviteProspect } from "./rush-invite";
import {
  useChapterLinks,
  useCreateChapterLink,
  useCreateProspectLink,
  type ChapterLinkView,
  type InviteListItem,
} from "./use-invites";

/** The links an invite's row can copy, by role, and how it makes one. */
export type InviteLinks = {
  read: {
    data: ChapterLinkView | undefined;
    isError: boolean;
    isFetching: boolean;
    refetch: () => unknown;
  };
  create: {
    mutateAsync: (input: { role: string }) => Promise<InviteListItem>;
    isPending: boolean;
  };
};

/**
 * Where an invite's link row gets its links. The app's own invite shares the
 * chapter's link for each role. One opened from a prospect makes a
 * single-use link of theirs, since only that marks them joined; it lists the
 * ones made while it is open.
 */
export function useInviteLinks({
  open,
  prospect,
}: {
  open: boolean;
  prospect: Pick<RushInviteProspect, "candidateId"> | undefined;
}): InviteLinks {
  const chapterRead = useChapterLinks({ enabled: open && !prospect });
  const chapterLink = useCreateChapterLink();
  const ownLink = useCreateProspectLink();
  const [made, setMade] = useState<
    { candidateId: string; link: InviteListItem }[]
  >([]);
  if (!prospect) return { read: chapterRead, create: chapterLink };
  const { candidateId } = prospect;
  return {
    read: {
      data: {
        links: made
          .filter((one) => one.candidateId === candidateId)
          .map((one) => one.link),
        defaultRole: null,
      },
      isError: false,
      isFetching: false,
      refetch: () => undefined,
    },
    create: {
      mutateAsync: async ({ role }) => {
        const link = await ownLink.mutateAsync({
          role,
          rush_candidate_id: candidateId,
        });
        setMade((before) => [{ candidateId, link }, ...before]);
        return link;
      },
      isPending: ownLink.isPending,
    },
  };
}

/**
 * The invite's link row, on web and the phone alike (#8554): the role's live
 * link and the row's one button. The button copies the link, or makes one
 * and copies it in the same press, and says itself how that went.
 *
 * - Making a link turns off the role's link before it, which may already be
 *   posted somewhere. So Make a link waits until the links are read, and a
 *   read that failed offers Try again in its place.
 * - A link that arrives after the invite was closed, or after another role
 *   was picked, is not copied: the row no longer shows what was asked for.
 */
export function useInviteLink({
  open,
  role,
  read,
  create,
  copying,
  mint,
  onMakeFailed,
}: {
  open: boolean;
  /** The role the invite is set to; null until the roles are read. */
  role: string | null;
  copying: CopyState;
  /** Each app's join address for a token. Throws where it can't make one. */
  mint: (token: string) => string;
  onMakeFailed: (error: unknown) => void;
} & InviteLinks) {
  const now = useRef({ open, role });
  useEffect(() => {
    now.current = { open, role };
  }, [open, role]);

  const link =
    read.data?.links.find(
      (entry) => entry.role === role && entry.status === "pending",
    ) ?? null;
  const unread = read.data === undefined;
  const failed = unread && read.isError;

  const make = (at: string) =>
    void copying.copy(
      at,
      async () => {
        const made = await create.mutateAsync({ role: at }).catch((error) => {
          onMakeFailed(error);
          throw new NothingToCopy();
        });
        if (!now.current.open || now.current.role !== at)
          throw new NothingToCopy();
        return mint(made.token);
      },
      "Make a link",
    );

  const button: {
    label: string;
    shown: CopyShown | null;
    pending: boolean;
    unmet: string | null;
    press: () => void;
  } = {
    label: link ? WORDS.copyLink : failed ? WORDS.tryAgain : WORDS.makeLink,
    shown: role ? copying.shownFor(role) : null,
    pending: create.isPending || (unread && (!failed || read.isFetching)),
    unmet: role ? null : WORDS.addAddressFirst,
    press: () => {
      if (failed) void read.refetch();
      else if (link)
        void copying.copy(link.role, () => mint(link.token), "Copy link");
      else if (role && !unread) make(role);
    },
  };
  return { link, failed, button };
}
