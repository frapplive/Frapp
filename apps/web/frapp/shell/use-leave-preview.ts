"use client";

import { usePathname } from "next/navigation";
import {
  newFrappFailureCopy,
  useNewFrappPreview,
  useSetNewFrappPreview,
} from "@repo/hooks";
import { currentAppPathFor, writeNewFrappCookie } from "../preview.js";
import { toast } from "../ui/toast";

/**
 * Turning the new Frapp off from inside it: the account's switch, then the
 * cookie, then the same address in today's app. Your menu's "Back to the
 * current Frapp" and Settings › Account's New Frapp switch (3F3, #7445) both
 * leave this way. The phone's is `apps/mobile/frapp/shell/use-leave-preview.ts`.
 */
export function useLeavePreview() {
  const pathname = usePathname();
  const preview = useNewFrappPreview();
  const setPreview = useSetNewFrappPreview();

  const leave = () => {
    setPreview.mutate(false, {
      onSuccess: () => {
        writeNewFrappCookie(false);
        window.location.replace(
          `${currentAppPathFor(pathname)}${window.location.search}`,
        );
      },
      onError: (error) => {
        const { title, body } = newFrappFailureCopy("leave", error);
        toast({ line: `${title}. ${body}` });
      },
    });
  };

  return {
    /** The account's switch is on: this browser is previewing. */
    on: preview.data?.on === true,
    leave,
    leaving: setPreview.isPending,
  };
}
