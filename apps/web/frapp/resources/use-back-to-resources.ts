"use client";

import { RESOURCES_WORDS } from "@repo/hooks";
import { useRouter } from "@repo/ui/web/page-move";
import { backToPage } from "@/lib/address/address";
import { useOpenedOver, useReturnTo } from "../shell/place-address";
import { PLACE_PATHS } from "../shell/pages";

/**
 * The way back from a form that a plus on Resources' own page opened, which is
 * that page and not the folder or list the form adds to. Null for a form
 * opened anywhere else. It goes Back there, or takes the form's place, so the
 * browser's Back never opens the form again.
 */
export function useBackToResources(): {
  to: string;
  onBack: () => void;
} | null {
  const router = useRouter();
  const over = useOpenedOver();
  const returnTo = useReturnTo();
  if (over !== PLACE_PATHS.resources) return null;
  return {
    to: RESOURCES_WORDS.resources,
    onBack: () => {
      const address = returnTo(PLACE_PATHS.resources);
      if (!backToPage(address)) router.replace(address);
    },
  };
}
