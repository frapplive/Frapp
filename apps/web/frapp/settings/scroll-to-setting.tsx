"use client";

import { ONE_SHOT_ADDRESS_PARAMS } from "@repo/validation";
import { useEffect } from "react";
import { consumeAddressParam } from "@/lib/address/address";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { useSearchParams } from "@repo/ui/web/page-move";

/**
 * Scrolls a Settings page to the row its address names (`?setting=`), where a
 * notice about that row opens (#8526). A page draws this beside its rows, so
 * it runs once they are there. The name then leaves the address, so coming
 * back from one of the page's tools stays where the member was.
 */
export function ScrollToSetting() {
  const named = useSearchParams().get(ONE_SHOT_ADDRESS_PARAMS.setting);
  useEffect(() => {
    if (!named) return;
    const row = [
      ...document.querySelectorAll<HTMLElement>("[data-setting]"),
    ].find((marked) => marked.dataset.setting === named);
    scrollWithin(row, { block: "center" });
    consumeAddressParam(ONE_SHOT_ADDRESS_PARAMS.setting, named);
  }, [named]);
  return null;
}
