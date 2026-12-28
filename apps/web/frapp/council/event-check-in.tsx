"use client";

import { useState } from "react";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  type CouncilEventDetail,
} from "@repo/hooks/council-events";
import {
  useCouncilEventLinks,
  type useCouncilEventActions,
} from "@repo/hooks/use-council-events";
import { drawQr } from "@repo/formatting/qr";
import { saveCodePicture } from "../recruitment/code-picture";
import { Button } from "@repo/ui/web/button";
import { MenuRowBody, menuRowClass } from "@repo/ui/web/menu-row";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Switch } from "@repo/ui/web/switch";
import { errorToast } from "@repo/ui/web/toast";
import { copyText } from "@repo/ui/web/copy";

/** One of the three, greyed until its code has loaded. */
const lineClass = (ready: boolean) =>
  menuRowClass(
    { disabled: !ready, hovers: true },
    "fr:w-full fr:text-left fr:no-underline",
  );

/**
 * Check-in at a council's event (#8909; board ce-2): the switch that opens
 * it, and the three ways to show its code. The link always leads to the code
 * on the screen now, so it can sit on a slide from the day the event is made;
 * the picture is for a room with no internet and never changes.
 */
export function CouncilCheckInButton({
  event,
  actions,
}: {
  event: CouncilEventDetail;
  actions: ReturnType<typeof useCouncilEventActions>;
}) {
  const [open, setOpen] = useState(false);
  const links = useCouncilEventLinks(event.id, open);
  const picture = links.data?.picture;
  const checkInOpen = actions.checkInAsked ?? event.check_in_open;
  const screen = links.data?.screen;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      padded={false}
      label={WORDS.checkIn}
      trigger={<Button label={WORDS.checkIn} variant="main" foldsTo="qrCode" />}
    >
      <div className="fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:border-b fr:border-line fr:px-4 fr:py-2 fr:font-semibold">
        {checkInOpen ? WORDS.checkInOpen : WORDS.checkInClosed}
        <Switch
          checked={checkInOpen}
          label={WORDS.checkIn}
          track="Council check-in"
          onCheckedChange={actions.setCheckIn}
        />
      </div>
      {links.isError ? (
        <p role="alert" className="fr:m-0 fr:px-4 fr:py-3 fr:text-text-muted">
          {WORDS.linksFailed}
        </p>
      ) : (
        <div className="fr:flex fr:flex-col fr:p-1.5">
          <a
            {...pressAttributes("Show council code")}
            href={screen}
            aria-disabled={screen ? undefined : true}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpen(false)}
            className={lineClass(Boolean(screen))}
          >
            <MenuRowBody
              icon="expandPane"
              label={WORDS.showCode}
              disabled={!screen}
            />
          </a>
          <button
            {...pressAttributes("Copy council code link")}
            type="button"
            disabled={!screen}
            onClick={() => {
              if (!screen) return;
              setOpen(false);
              copyText(
                screen,
                WORDS.linkCopied,
                "council event: code link",
                WORDS.linkNotCopied,
              );
            }}
            className={lineClass(Boolean(screen))}
          >
            <MenuRowBody
              icon="link"
              label={WORDS.copyLink}
              hint={WORDS.forSlide}
              disabled={!screen}
            />
          </button>
          <button
            {...pressAttributes("Download council code picture")}
            type="button"
            disabled={!picture}
            onClick={() => {
              if (!picture) return;
              setOpen(false);
              const drawing = drawQr(picture, { mark: false });
              void saveCodePicture(drawing, event.name).catch(() =>
                errorToast({ line: WORDS.pictureFailed }),
              );
            }}
            className={lineClass(Boolean(picture))}
          >
            <MenuRowBody
              icon="photo"
              label={WORDS.picture}
              hint={WORDS.noInternet}
              disabled={!picture}
            />
          </button>
        </div>
      )}
    </Popover>
  );
}
