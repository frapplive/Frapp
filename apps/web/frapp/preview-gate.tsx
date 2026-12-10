"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useNewFrappPreview } from "@repo/hooks";
import {
  currentAppAddress,
  readNewFrappCookie,
  currentAppPathFor,
  writeNewFrappCookie,
} from "./preview.js";

/** Set in this tab once the gate has reloaded out of the new app. */
const RELOADED_KEY = "frapp_new_reloaded";

/**
 * The cookie only steers routing; the account's switch is the truth (#6443).
 * When the account turns out not to back the cookie (refused by the API, switched
 * off on another device, signed out, or the first read fails), the cookie is
 * cleared and the page reloads at the same address, query included, which
 * then serves the current app.
 *
 * That reload only leaves the new app if the cookie is really gone. One this
 * page can't clear (set by hand with another path or domain, or hidden from
 * scripts) is still sent, so the same address would be rewritten here again
 * and refused again, for ever. So the gate reloads at the plain address once
 * a tab at most, and only when it can see the cookie is gone; otherwise it
 * leaves by the address no rewrite takes (`currentAppAddress`).
 */
export function PreviewGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const preview = useNewFrappPreview();
  // Fails closed: nothing of the new app draws until the account is known to
  // back the cookie, and a first read that fails (after the client's own
  // retries) sends the browser to the current app, as a switch that is off
  // does. A cookie left from another account on this browser never shows it.
  //
  // Once the account has answered, its answer decides, not the state of the
  // latest read. A failed write reads the switch again
  // (`useSetNewFrappPreview`), and when that read fails too (the API is
  // down, or the connection is up but going nowhere) the query is in error
  // with the last answer still held. Taking that for a refusal would throw
  // a tester out of the new app with their switch still on, and the next
  // page load would pull them back in.
  const known = preview.data;
  const backed = known?.on === true;
  const refused = known ? !known.on : preview.isError;
  // Strict mode runs an effect twice; the second run must not read the first
  // run's mark as a reload that failed.
  const leaving = useRef(false);

  useEffect(() => {
    if (backed) forgetReload();
  }, [backed]);

  useEffect(() => {
    if (!refused || leaving.current) return;
    leaving.current = true;
    writeNewFrappCookie(false);
    const path = currentAppPathFor(pathname);
    const search = window.location.search;
    const reloadLeaves = !readNewFrappCookie() && firstReload();
    window.location.replace(
      reloadLeaves ? `${path}${search}` : currentAppAddress(path, search),
    );
  }, [refused, pathname]);

  return backed ? children : null;
}

/**
 * True the first time in this tab, and false after: a gate refused again with
 * the mark set is one its own reload came back to. False too when the mark
 * can't be kept (storage blocked), since then nothing would stop a loop.
 */
function firstReload(): boolean {
  try {
    if (window.sessionStorage.getItem(RELOADED_KEY) !== null) return false;
    window.sessionStorage.setItem(RELOADED_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/** The new app drew, so the next refusal is a new one and may reload. */
function forgetReload(): void {
  try {
    window.sessionStorage.removeItem(RELOADED_KEY);
  } catch {
    // Nothing was kept.
  }
}
