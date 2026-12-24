"use client";

import { SETTING_PARAM } from "@repo/hooks/settings-pages";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useReplaceAddress } from "../shell/use-replace-address";
import { scrollWithin } from "../ui/scroll-within";

/**
 * Scrolls a Settings page to the row its address names (`?setting=`), where a
 * notice about that row opens (#8526). A page draws this beside its rows, so
 * it runs once they are there. The name then leaves the address, so coming
 * back from one of the page's tools stays where the member was.
 */
export function ScrollToSetting() {
  const pathname = usePathname();
  const params = useSearchParams();
  const replace = useReplaceAddress();
  const named = params.get(SETTING_PARAM);
  useEffect(() => {
    if (!named) return;
    const row = [
      ...document.querySelectorAll<HTMLElement>("[data-setting]"),
    ].find((marked) => marked.dataset.setting === named);
    scrollWithin(row, { block: "center" });
    const rest = new URLSearchParams(params.toString());
    rest.delete(SETTING_PARAM);
    const search = rest.toString();
    replace(search ? `${pathname}?${search}` : pathname);
  }, [named, params, pathname, replace]);
  return null;
}
