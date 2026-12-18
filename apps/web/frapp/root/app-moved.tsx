"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import {
  APP_MOVED_WORDS,
  PRODUCTION_API_ORIGIN,
  PRODUCTION_APP_ORIGIN,
  STORE_LISTING_URLS,
} from "@repo/validation";
import { frappApiBaseUrl } from "../api-base";
import { GateFrame, GateLink } from "../gate/gate-frame";
import { Button } from "../ui/button";

/** How often an open page asks again, beside every return to the tab. */
const MOVED_RECHECK_MS = 5 * 60_000;

/**
 * Whether a `GET /v1/client-policy` answer says this deployment moved
 * (#7334). Only a literal `true` counts: anything else, an older API
 * included, leaves the app open.
 */
export function readMoved(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as Record<string, unknown>).moved === true
  );
}

/**
 * Whether this web's API says the chapter moved to production. Asked on
 * every origin but production's, which can never be moved
 * (`movedToProduction` in the API), so the real app makes no extra request.
 *
 * Like the phone's check it fails open, and keeps a block it already has:
 * only an answer sets it, and a failed request changes nothing. It needs no
 * provider and no session, so it covers sign-in and the public pages too.
 */
export function useAppMoved(): boolean {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (window.location.origin === PRODUCTION_APP_ORIGIN) return;
    const api = frappApiBaseUrl();
    let live = true;
    const ask = () => {
      fetch(`${api}/v1/client-policy`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: unknown) => {
          if (live && data !== null) setMoved(readMoved(data));
        })
        .catch(() => {});
    };
    ask();
    const onVisible = () => {
      if (document.visibilityState === "visible") ask();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(ask, MOVED_RECHECK_MS);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
  return moved;
}

/** The production app's installers, in the order the notice names them. */
const MOVED_INSTALLS = [
  { key: "ios", href: STORE_LISTING_URLS.ios },
  { key: "android", href: STORE_LISTING_URLS.android },
  {
    key: "windows",
    href: `${PRODUCTION_API_ORIGIN}/v1/desktop/downloads/windows`,
  },
  { key: "mac", href: `${PRODUCTION_API_ORIGIN}/v1/desktop/downloads/mac` },
] as const;

/**
 * The staging web and desktop once the chapter moved to production (#7334):
 * the notice stands in place of every page, signed in or not, with the
 * same page on production as its one action and the real app's installers
 * beside it. The phone shows the same words over Frapp Staging
 * (`apps/mobile/components/client-policy-gate.tsx`).
 */
export function AppMoved({ children }: { children: ReactNode }) {
  const moved = useAppMoved();
  return moved ? <AppMovedNotice /> : <>{children}</>;
}

/**
 * The same page on production: a link a member or prospect was sent before
 * the move (a withdraw link, a bid, an invite, a form's QR code) keeps its
 * path and token, which the move copied, so it still works there.
 */
export function productionAddress(location: {
  pathname: string;
  search: string;
}): string {
  return `${PRODUCTION_APP_ORIGIN}${location.pathname}${location.search}`;
}

export function AppMovedNotice() {
  const last = MOVED_INSTALLS.length - 1;
  return (
    <GateFrame label={APP_MOVED_WORDS.title}>
      <header className="fr:flex fr:flex-col fr:gap-2">
        <h1 className="fr:text-heading fr:font-semibold">
          {APP_MOVED_WORDS.title}
        </h1>
        <p className="fr:text-body fr:text-text-muted">
          {APP_MOVED_WORDS.line}
        </p>
      </header>
      <p className="fr:text-label fr:text-text-muted">
        {APP_MOVED_WORDS.orGet}{" "}
        {MOVED_INSTALLS.map((install, index) => (
          <Fragment key={install.key}>
            {index === 0 ? null : index === last ? " or " : ", "}
            <GateLink href={install.href}>
              {APP_MOVED_WORDS.places[install.key]}
            </GateLink>
          </Fragment>
        ))}
        .
      </p>
      <div className="fr:flex fr:items-center fr:justify-end">
        <Button asChild variant="main">
          <a href={productionAddress(window.location)}>
            {APP_MOVED_WORDS.openWeb}
          </a>
        </Button>
      </div>
    </GateFrame>
  );
}
