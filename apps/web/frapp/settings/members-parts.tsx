"use client";

import { MEMBERS_PAGE_WORDS } from "@repo/hooks";
import { useNetwork } from "@/lib/providers/network-provider";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { LinkButton } from "@repo/ui/web/link-button";
import { errorToast } from "@repo/ui/web/toast";
import { useWayBack } from "./use-levels";

/**
 * The pieces Members and invites' views share on web (3F6, #7448): the back
 * link above a view, a row's chevron, and a list row's name that opens it.
 * The phone's are
 * `apps/mobile/frapp/settings/members-parts.tsx`.
 */

/** "Back" to the list or page a view opened from, as Chat's Blocked members has. */
export function BackLink({
  to,
  onBack,
}: {
  /** Where it goes: "Members and invites", "Member fields". */
  to: string;
  onBack: () => void;
}) {
  const back = useWayBack({ to, onBack });
  return (
    <div className="fr:mb-2">
      <LinkButton
        label={back.to}
        symbol="back"
        track="members-parts: to"
        onClick={back.onBack}
      />
    </div>
  );
}

/**
 * A reorderable row's name, which opens its thing: the whole name takes the
 * press, as a settings row's does, while the grip beside it drags.
 */
export function OpenName({
  name,
  onOpen,
}: {
  name: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "fr:w-full fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-body fr:text-text fr:hover:underline",
        FOCUS_CLASS,
      )}
    >
      {name}
    </button>
  );
}

/** Says a change can't be made offline, and is true when it can't. */
export function useRefuseOffline(): () => boolean {
  const { isOffline } = useNetwork();
  return () => {
    if (isOffline) errorToast({ line: MEMBERS_PAGE_WORDS.offline });
    return isOffline;
  };
}
