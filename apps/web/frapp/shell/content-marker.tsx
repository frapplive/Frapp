"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { realPathFor } from "../preview.js";
import { useContentReady } from "../ui/content-ready";
import { moveScreenFor } from "./move-screen";
import { MoveTimerHost } from "./move-timer";

/**
 * Click to content for every page of the new look (#7604), mounted once in
 * each of its roots (the shell, the standalone pages, the public pages): the
 * timer's host, and the marker keyed on the address alone (`moveScreenFor`).
 * A page's content is there once no shared skeleton shows
 * (`ui/content-ready.ts`), so no page carries a marker of its own. Keying on
 * the address, never on what a page has drawn, keeps a window that briefly
 * redraws its old page at the press from ending the move early.
 */
export function MoveTiming() {
  return (
    <>
      <MoveTimerHost />
      {/* The address's query is read on the client only. */}
      <Suspense fallback={null}>
        <AddressMarker />
      </Suspense>
    </>
  );
}

function AddressMarker() {
  const pathname = realPathFor(usePathname());
  const search = useSearchParams();
  const { screen, of } = moveScreenFor(pathname, search.toString());
  useContentReady(screen, of);
  return null;
}
