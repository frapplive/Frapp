"use client";

import { useSearchParams } from "@repo/ui/web/page-move";
import { useAddress } from "../shell/use-address";

/**
 * Which of a council page's lists is open: a step in the address, as a
 * chapter's Recruitment has it, so a reload stays on it and Back takes it off.
 * The first of them is the page with no `param`.
 */
export function useCouncilView<View extends string>(
  param: string,
  views: readonly [{ value: View }, ...{ value: View }[]],
): [View, (next: View) => void] {
  const { push } = useAddress();
  const at = useSearchParams().get(param);
  const first = views[0].value;
  const view = views.find(({ value }) => value === at)?.value ?? first;
  const setView = (next: View) => {
    if (next !== view) push({ [param]: next === first ? null : next });
  };
  return [view, setView];
}
