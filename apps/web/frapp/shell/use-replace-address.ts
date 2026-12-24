"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { goWithinPage } from "@/lib/address/address";

/**
 * Shows an address in place of the one open: within the page already open,
 * without asking the server and keeping the entry's mark (`goWithinPage`);
 * from another page, the router's replace.
 */
export function useReplaceAddress(): (href: string) => void {
  const router = useRouter();
  return useCallback(
    (href) => {
      if (!goWithinPage(href, "replace")) router.replace(href);
    },
    [router],
  );
}
