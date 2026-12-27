"use client";

import { useState, type ReactNode } from "react";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  type CouncilEventDetail,
} from "@repo/hooks/council-events";
import {
  useCouncilEventLinks,
  type useCouncilEventActions,
} from "@repo/hooks/use-council-events";
import { drawQr } from "@repo/formatting/qr";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import { saveCodePicture } from "../recruitment/code-picture";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { copyText } from "../ui/copy";
import { FOCUS_CLASS } from "../ui/focus";
import { MENU_ITEM_CLASS } from "../ui/menu";
import { Popover } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";

const LINE_CLASS = cn(
  MENU_ITEM_CLASS,
  "fr:w-full fr:border-0 fr:bg-transparent fr:text-left fr:text-text fr:no-underline fr:hover:bg-fill-active fr:disabled:cursor-default fr:disabled:text-text-off",
  FOCUS_CLASS,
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
      trigger={
        <Button variant="main" glyph={<S.qrCode aria-hidden="true" />}>
          {WORDS.checkIn}
        </Button>
      }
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
            className={LINE_CLASS}
          >
            <Line icon={<S.expandPane />}>{WORDS.showCode}</Line>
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
            className={LINE_CLASS}
          >
            <Line icon={<S.link />} aside={WORDS.forSlide}>
              {WORDS.copyLink}
            </Line>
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
                errorToast({ line: FORM_CODE_WORDS.saveFailed }),
              );
            }}
            className={LINE_CLASS}
          >
            <Line icon={<S.photo />} aside={WORDS.noInternet}>
              {WORDS.picture}
            </Line>
          </button>
        </div>
      )}
    </Popover>
  );
}

function Line({
  icon,
  aside,
  children,
}: {
  icon: ReactNode;
  aside?: string;
  children: string;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        className="fr:flex fr:shrink-0 fr:text-text-muted fr:[&_svg]:size-icon"
      >
        {icon}
      </span>
      <span className="fr:min-w-0 fr:flex-1">{children}</span>
      {aside ? (
        <span className="fr:shrink-0 fr:text-meta fr:font-regular fr:text-text-muted">
          {aside}
        </span>
      ) : null}
    </>
  );
}
