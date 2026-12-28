"use client";

import type { ReactNode } from "react";
import type { InviteCardWords, InviteFlow } from "@repo/hooks/use-invite-flow";
import {
  mintJoinUrl,
  openInAppUrl,
  START_WORDS,
  type NativePlatform,
} from "@repo/validation";
import { appInstallUrl } from "@/lib/app-install";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { cn } from "../../ui/cn";
import { writeClipboard } from "@repo/ui/web/copy";
import { Face } from "@repo/ui/web/face";
import { errorToast, toast } from "@repo/ui/web/toast";
import { LinkField } from "../find/asks";
import { Stage, useAround } from "../stage";
import { Later, Says } from "../words";

/**
 * An invite, said over the ways in or the way through the door: whose it is,
 * with their face, and what is inside.
 */
export function Invited({ card }: { card: InviteCardWords }) {
  const { beside, narrow } = useAround();
  const { sharer, school } = card;
  return (
    // Its words stand as one block, further from what is pressed under them.
    <div
      className={cn(
        "fr:flex fr:flex-col fr:gap-3",
        !narrow && "fr:pb-1",
        !beside && "fr:items-center",
      )}
    >
      <div className="fr:flex fr:max-w-full fr:min-w-0 fr:items-center fr:gap-2.5">
        {sharer ? (
          <span aria-hidden="true" className="fr:flex fr:shrink-0">
            <Face name={sharer.name} src={sharer.photo} size="medium" />
          </span>
        ) : null}
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:text-meta fr:text-text-muted">
          {sharer ? (
            <p className="fr:m-0 fr:truncate">
              <span className="fr:font-semibold fr:text-text">
                {sharer.name}
              </span>
              {sharer.title ? START_WORDS.sharerTitle(sharer.title) : null}
            </p>
          ) : null}
          <p
            className={
              sharer
                ? "fr:m-0 fr:truncate"
                : cn("fr:m-0 fr:text-balance", !beside && "fr:text-center")
            }
          >
            {school}
          </p>
        </div>
      </div>
      <Says title={card.title} line={card.line} />
    </div>
  );
}

/** Signed in before the link was opened: the invite, and through its door. */
export function DoorStep({
  flow,
  card,
  email,
}: {
  flow: InviteFlow;
  card: InviteCardWords;
  /** The account that would go in. */
  email: string | null;
}) {
  return (
    <Stage step="door" label={card.title} view={flow.street} back={flow.back}>
      <Invited card={card} />
      <Button
        label={START_WORDS.continue}
        variant="main"
        wide
        onClick={flow.goIn}
      />
      {email ? (
        <Later
          label={START_WORDS.notYou(email)}
          track="invite-flow: not this account"
          held={flow.doing}
          onClick={flow.signInAnotherWay}
        />
      ) : null}
      <FindAnother flow={flow} />
    </Stage>
  );
}

/**
 * In a phone's browser the app is the way in (Paul, 2026-11-21): it opens on
 * this invite, and it can be got from here first. An install keeps nothing of
 * the link that led to it, so the way to the store copies the invite, and the
 * app has a Paste button for it (#8844).
 */
export function AppStep({
  flow,
  card,
  token,
  phone,
  brand,
}: {
  flow: InviteFlow;
  card: InviteCardWords;
  token: string;
  phone: NativePlatform;
  brand: boolean;
}) {
  const copy = () => void copyInvite(token, flow.record);
  return (
    <Stage
      step="app"
      label={card.title}
      view={flow.street}
      brand={brand}
      back={flow.back}
    >
      <Invited card={card} />
      <ButtonLink
        label={START_WORDS.openInFrapp}
        href={openInAppUrl(phone, token)}
        variant="main"
        wide
        // An Android phone without the app goes to the store from here too.
        onClick={phone === "android" ? copy : undefined}
      />
      <Later
        label={START_WORDS.getFrapp}
        href={appInstallUrl(phone)}
        onClick={copy}
      />
    </Stage>
  );
}

/**
 * Called inside the press, or the browser refuses it. The invite funnel has
 * it, because nobody has to be signed in here for anything else to be kept.
 */
async function copyInvite(token: string, record: InviteFlow["record"]) {
  try {
    const link = mintJoinUrl(window.location.origin, token);
    await writeClipboard(link, "Invite link");
  } catch {
    record({ step: "link-copy-failed" });
    errorToast({
      line: START_WORDS.inviteNotCopied,
      track: "invite-flow: copy failed",
    });
    return;
  }
  record({ step: "link-copied" });
  toast({ line: START_WORDS.inviteCopied, track: "invite-flow: copied" });
}

/**
 * What an invite comes to when there is nobody to let in: a title, a line, the
 * one thing to do about it and the quiet way out.
 */
export function InviteAnswer({
  flow,
  step,
  brand,
  title,
  line,
  layers,
  children,
}: {
  flow: InviteFlow;
  step: string;
  /** Frapp's name over it, for someone who hasn't signed in. */
  brand: boolean;
  title: string;
  line?: string | null;
  layers?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Stage
      step={step}
      label={title}
      view={flow.street}
      brand={brand}
      back={flow.back}
      layers={layers}
    >
      <Says title={title} line={line} />
      {children}
    </Stage>
  );
}

/** A link that doesn't work: another one, or another chapter. */
export function OtherLink({ flow }: { flow: InviteFlow }) {
  return (
    <>
      <Button
        label={START_WORDS.pasteLink}
        variant="main"
        wide
        onClick={flow.paste}
      />
      <FindAnother flow={flow} />
    </>
  );
}

export function FindAnother({ flow }: { flow: InviteFlow }) {
  return flow.findAnother ? (
    <Later label={START_WORDS.findAnother} onClick={flow.findAnother} />
  ) : null;
}

/** Another link, pasted at the door of the one that doesn't work. */
export function PasteStep({ flow }: { flow: InviteFlow }) {
  return (
    <Stage
      step="paste"
      label={START_WORDS.pasteLink}
      view={flow.street}
      back={flow.back}
    >
      <LinkField flow={{ ...flow, member: false }} />
    </Stage>
  );
}
