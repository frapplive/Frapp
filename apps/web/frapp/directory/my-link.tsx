"use client";

import { DIRECTORY_WORDS as WORDS, useMyChapterLinkShare } from "@repo/hooks";
import { mintJoinUrl } from "@repo/validation";
import { copyText } from "../ui/copy";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";

/**
 * A chapter link's address on this site (`mintJoinUrl`), or null when the
 * token can't make one. The founder's Bring them in shares it too (#6562).
 */
export function joinUrlFor(token: string): string | null {
  try {
    return mintJoinUrl(window.location.origin, token);
  } catch {
    return null;
  }
}

/**
 * A member's own copy of the chapter link (#6560), for someone who can't
 * invite: whoever opens it sees them as who saved them a seat. Officers keep
 * the Invite dialog and its per-role links. Null when there is nothing to
 * copy: the viewer can invite, the read is out, or the chapter has no live
 * link (an officer makes it).
 */
export function useMyLinkItem(canInvite: boolean) {
  const mine = useMyChapterLinkShare({ enabled: !canInvite });
  const token = canInvite ? null : (mine.data?.token ?? null);
  if (!token) return null;
  const url = joinUrlFor(token);
  return {
    label: WORDS.copyLink,
    icon: <S.link />,
    /** The address, for the header's own button when this is all it holds. */
    url,
    onSelect: () => {
      if (!url) {
        errorToast({ line: WORDS.copyLinkFailed });
        return;
      }
      copyText(url, WORDS.linkCopied, "Copy my link", WORDS.copyLinkFailed);
    },
  };
}
