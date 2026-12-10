"use client";

import "./globals.css";
import * as Sentry from "@sentry/nextjs";
import localFont from "next/font/local";
import { useEffect } from "react";

/**
 * App Router last-resort error boundary. Replaces the root layout, so it
 * must render its own `<html>`/`<body>` and re-establish Figtree + the
 * landing stylesheet. Do not import landing components here — this boundary
 * catches failures in that tree.
 *
 * Drawn with the site's own classes (`app/site.css`): the prose page's
 * heading and lead, and the main button.
 *
 * `Sentry.captureException` is a no-op when `NEXT_PUBLIC_LANDING_SENTRY_DSN`
 * is unset. The payload still goes through `beforeSend` when Sentry is live.
 */

const figtree = localFont({
  src: "../../../packages/theme/fonts/FigtreeVF.woff2",
  variable: "--font-figtree",
  weight: "300 900",
  display: "swap",
});

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en" className={figtree.variable}>
      <body>
        <main className="error-page">
          <h1 className="d">This page could not load.</h1>
          <p className="page-lead">
            The page couldn&apos;t finish loading, and the error has been reported. Reloading usually
            clears it.
          </p>
          <button type="button" className="act" onClick={() => reset()}>
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
