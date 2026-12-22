"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupUrl,
  type RushSignupCode,
} from "@repo/hooks/rush-signups";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { copyText } from "../ui/copy";
import { IconButton } from "../ui/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { Viewer, ViewerClose } from "../ui/viewer";

/** Where the public form lives: this app's own origin. */
function formUrl(path: string): string {
  return rushSignupUrl(
    typeof window === "undefined" ? "" : window.location.origin,
    path,
  );
}

/**
 * The QR code for a link, as a PNG data address, large enough to print on a
 * table tent: the size, margin and correction today's settings page saves.
 * `null` until it is drawn, or when it can't be.
 */
function useQr(url: string): { data: string | null; failed: boolean } {
  const [drawn, setDrawn] = useState<{
    url: string;
    data: string | null;
  } | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M" })
      .then((data) => {
        if (live) setDrawn({ url, data });
      })
      .catch(() => {
        if (!live) return;
        setDrawn({ url, data: null });
        errorToast({ line: WORDS.qrFailed });
      });
    return () => {
      live = false;
    };
  }, [url]);
  const mine = drawn?.url === url ? drawn : null;
  return { data: mine?.data ?? null, failed: mine !== null && !mine.data };
}

function download(data: string, name: string) {
  const link = document.createElement("a");
  link.href = data;
  link.download = `${name.replace(/[^\w-]+/g, "-").toLowerCase()}-qr.png`;
  link.click();
}

/**
 * One code opened beside Sign-ups (R14Signups): its QR code, the link, and
 * Show full screen, Copy link and Download. Full screen fills the window
 * with the code, for a laptop turned round on a table. 3F's interest-form
 * settings port can draw the same card.
 */
export function CodeCard({
  code,
  onClose,
  back,
}: {
  code: RushSignupCode;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const url = formUrl(code.path);
  const drawing = useQr(url);
  const qr = drawing.data;
  const [full, setFull] = useState(false);
  const shown = url.replace(/^https?:\/\//, "");

  return (
    <Pane width={back ? "fill" : "side"} aria-label={code.name}>
      <PaneHeader
        title={code.name}
        compact
        back={back}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        <div className="fr:flex fr:flex-col fr:items-center fr:gap-3 fr:pt-2 fr:pb-6">
          <div className="fr:size-qr-code fr:overflow-hidden fr:rounded-group">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data address
              <img
                src={qr}
                alt={WORDS.qrFor(code.name)}
                className="fr:block fr:size-full"
              />
            ) : null}
          </div>
          <p className="fr:m-0 fr:max-w-full fr:text-center fr:text-meta fr:break-all fr:text-text-muted">
            {shown}
          </p>
          <Button variant="main" onClick={() => setFull(true)}>
            {WORDS.fullScreen}
          </Button>
          <div className="fr:flex fr:flex-wrap fr:justify-center fr:gap-2">
            <Button
              onClick={() =>
                copyText(
                  url,
                  WORDS.copied,
                  "Copy sign-up link",
                  WORDS.copyFailed,
                )
              }
            >
              {WORDS.copyLink}
            </Button>
            <Button
              unmet={drawing.failed ? WORDS.qrFailedWord : null}
              pending={!qr && !drawing.failed}
              onClick={() => {
                if (qr) download(qr, code.name);
              }}
            >
              {WORDS.download}
            </Button>
          </div>
        </div>
      </PaneBody>
      <Viewer
        open={full}
        onClose={() => setFull(false)}
        label={WORDS.qrFor(code.name)}
      >
        <div className="fr:flex fr:size-full fr:flex-col fr:items-center fr:justify-center fr:gap-4 fr:p-6">
          <div className="fr:absolute fr:top-4 fr:right-4">
            <ViewerClose asChild>
              <IconButton label={CONTROL_WORDS.close}>
                <S.close aria-hidden="true" />
              </IconButton>
            </ViewerClose>
          </div>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data address
            <img
              src={qr}
              alt={WORDS.qrFor(code.name)}
              className="fr:block fr:aspect-square fr:max-h-full fr:max-w-full fr:rounded-group"
            />
          ) : null}
          {/* Its link is there to read and copy: a click on it isn't off. */}
          <p data-viewer-hold className="fr:m-0 fr:text-title fr:text-text">
            {shown}
          </p>
        </div>
      </Viewer>
    </Pane>
  );
}
