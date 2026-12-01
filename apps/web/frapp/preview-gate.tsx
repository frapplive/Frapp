"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { statusOf } from "@repo/api-sdk";
import { useNewFrappPreview } from "@repo/hooks";
import { realPathFor, writeNewFrappCookie } from "./preview.js";

/**
 * The cookie only steers routing; the account's switch is the truth (#6443).
 * When the account turns out not to back the cookie (not allowlisted, switched
 * off on another device, signed out), the cookie is cleared and the page
 * reloads at the same address, which then serves the current app.
 */
export function PreviewGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const preview = useNewFrappPreview();
  const refused =
    (preview.isSuccess && !preview.data.on) ||
    (preview.isError && statusOf(preview.error) === 401);

  useEffect(() => {
    if (!refused) return;
    writeNewFrappCookie(false);
    window.location.replace(realPathFor(pathname));
  }, [refused, pathname]);

  return refused ? null : children;
}

