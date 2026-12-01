"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useNewFrappPreview } from "@repo/hooks";
import { realPathFor, writeNewFrappCookie } from "./preview.js";

/**
 * The cookie only steers routing; the account's switch is the truth (#6443).
 * When the account turns out not to back the cookie (not allowlisted, switched
 * off on another device, signed out, or the read fails), the cookie is
 * cleared and the page reloads at the same address, query included, which
 * then serves the current app.
 */
export function PreviewGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const preview = useNewFrappPreview();
  // Fails closed: nothing of the new app draws until the account is known to
  // back the cookie, and a read that fails (after the client's own retries)
  // sends the browser to the current app, as a switch that is off does. A
  // cookie left from another account on this browser never shows it.
  const backed = preview.isSuccess && preview.data.on;
  const refused = (preview.isSuccess && !preview.data.on) || preview.isError;

  useEffect(() => {
    if (!refused) return;
    writeNewFrappCookie(false);
    window.location.replace(
      `${realPathFor(pathname)}${window.location.search}`,
    );
  }, [refused, pathname]);

  return backed ? children : null;
}

