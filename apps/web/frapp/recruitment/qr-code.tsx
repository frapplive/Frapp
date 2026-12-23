"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupUrl,
} from "@repo/hooks/rush-signups";
import { CONTROL_WORDS } from "@repo/validation";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { Viewer, ViewerClose } from "../ui/viewer";

/** Where the public form lives: this app's own origin. */
export function formUrl(path: string): string {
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
export function useQr(url: string | null): {
  data: string | null;
  failed: boolean;
} {
  const [drawn, setDrawn] = useState<{
    url: string;
    data: string | null;
  } | null>(null);
  useEffect(() => {
    if (url === null) return;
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

/** Saves the code as `<name>-qr.png`. */
export function downloadQr(data: string, name: string) {
  const link = document.createElement("a");
  link.href = data;
  link.download = `${name.replace(/[^\w-]+/g, "-").toLowerCase()}-qr.png`;
  link.click();
}

/** The address without its scheme, as a person reads it out. */
export const shownUrl = (url: string) => url.replace(/^https?:\/\//, "");

/** A code at the size a phone across a table reads; its space holds meanwhile. */
export function QrPicture({
  data,
  label,
}: {
  data: string | null;
  label: string;
}) {
  return (
    <div className="fr:aspect-square fr:w-qr-code fr:max-w-full fr:overflow-hidden fr:rounded-group">
      {data ? (
        // eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data address
        <img src={data} alt={label} className="fr:block fr:size-full" />
      ) : null}
    </div>
  );
}

/** The code filling the window, for a laptop turned round on a table. */
export function QrFullScreen({
  open,
  onClose,
  data,
  label,
  url,
}: {
  open: boolean;
  onClose: () => void;
  data: string | null;
  label: string;
  url: string;
}) {
  return (
    <Viewer open={open} onClose={onClose} label={label}>
      <div className="fr:flex fr:size-full fr:flex-col fr:items-center fr:justify-center fr:gap-4 fr:p-6">
        <div className="fr:absolute fr:top-4 fr:right-4">
          <ViewerClose asChild>
            <IconButton label={CONTROL_WORDS.close}>
              <S.close aria-hidden="true" />
            </IconButton>
          </ViewerClose>
        </div>
        {data ? (
          // eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data address
          <img
            src={data}
            alt={label}
            className="fr:block fr:aspect-square fr:max-h-full fr:max-w-full fr:rounded-group"
          />
        ) : null}
        {/* Its link is there to read and copy: a click on it isn't off. */}
        <p data-viewer-hold className="fr:m-0 fr:text-title fr:text-text">
          {shownUrl(url)}
        </p>
      </div>
    </Viewer>
  );
}
