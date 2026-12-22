import { act, renderHook } from "@testing-library/react";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { useKeptMemory } from "@repo/hooks/kept-view";
import { onTestFinished } from "vitest";

/**
 * As though another page (`/chat?channel=c1`) had opened the record a spec's
 * address names (`member=u1`), for a page's own way back. The shell remembers
 * that as the address changes (`RememberAddress`), which a page drawn alone
 * doesn't do; `frapp/shell/keeps-your-place.spec.tsx` holds that half. Call
 * it before the page is drawn.
 */
export function openedFrom(record: string, address: string): void {
  const { result, unmount } = renderHook(() => useKeptMemory());
  act(() =>
    result.current.write(`opener:${record}`, { address, through: null }),
  );
  unmount();
  onTestFinished(() => act(() => dropAllKeptDrafts()));
}
