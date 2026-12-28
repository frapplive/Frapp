import { DIRECTORY_WORDS as WORDS, useMyChapterLinkShare } from "@repo/hooks";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { copyText } from "@repo/ui/phone/copy";

/**
 * A member's own copy of the chapter link (#6560), for someone who can't
 * invite: whoever opens it sees them as who saved them a seat. Officers keep
 * the Invite sheet and its per-role links. Null when there is nothing to
 * copy: the viewer can invite, the read is out, or the chapter has no live
 * link (an officer makes it).
 */
export function useMyLinkItem(canInvite: boolean): {
  label: string;
  icon: "link";
  /** The address, for the header's own button when this is all it holds. */
  url: string;
  onSelect: () => void;
} | null {
  const mine = useMyChapterLinkShare({ enabled: !canInvite });
  const token = canInvite ? null : (mine.data?.token ?? null);
  if (!token) return null;
  const url = webJoinUrl(token);
  return {
    label: WORDS.copyLink,
    icon: "link",
    url,
    onSelect: () => {
      copyText(url, WORDS.linkCopied, "Copy my link", WORDS.copyLinkFailed);
    },
  };
}
