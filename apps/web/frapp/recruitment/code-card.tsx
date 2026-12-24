"use client";

import { useState } from "react";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  type RushSignupCode,
} from "@repo/hooks/rush-signups";
import { Button } from "../ui/button";
import { useCopying } from "../ui/copy";
import { CopyWordsButton } from "../ui/copy-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  downloadQr,
  formUrl,
  QrFullScreen,
  QrPicture,
  shownUrl,
  useQr,
} from "./qr-code";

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
  const copying = useCopying();
  const drawing = useQr(url);
  const qr = drawing.data;
  const [full, setFull] = useState(false);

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
          <QrPicture data={qr} label={WORDS.qrFor(code.name)} />
          <p className="fr:m-0 fr:max-w-full fr:text-center fr:text-meta fr:break-all fr:text-text-muted">
            {shownUrl(url)}
          </p>
          <Button variant="main" onClick={() => setFull(true)}>
            {WORDS.fullScreen}
          </Button>
          <div className="fr:flex fr:flex-wrap fr:justify-center fr:gap-2">
            <CopyWordsButton
              size="base"
              label={WORDS.copyLink}
              shown={copying.shownFor("link")}
              onCopy={() =>
                void copying.copy("link", () => url, "Copy sign-up link")
              }
            />
            <Button
              unmet={drawing.failed ? WORDS.qrFailedWord : null}
              pending={!qr && !drawing.failed}
              onClick={() => {
                if (qr) downloadQr(qr, code.name);
              }}
            >
              {WORDS.download}
            </Button>
          </div>
        </div>
      </PaneBody>
      <QrFullScreen
        open={full}
        onClose={() => setFull(false)}
        data={qr}
        label={WORDS.qrFor(code.name)}
        url={url}
      />
    </Pane>
  );
}
