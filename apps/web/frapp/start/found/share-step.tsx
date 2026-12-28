"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { linkPicture } from "@repo/house-scene/link-picture";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Field, TextArea } from "@repo/ui/web/field";
import { InviteCard } from "@repo/ui/web/invite-card";
import { growField } from "@repo/ui/web/grow-field";
import { Aside, Stage, useAround } from "../stage";
import { Later, Says } from "../words";

/**
 * Inviting the members: what the founder says, already written, the link as it
 * will look where it is sent, and the browser's own share sheet to send it
 * with. A browser that has none copies the link, and what goes with it is said
 * where it is pasted.
 */
export function ShareStep({ flow }: { flow: FoundFlow }) {
  const { copied, hasLink } = flow;
  const unmet = hasLink ? null : START_WORDS.linkNotReady;
  const copy =
    copied === "copied"
      ? START_WORDS.copied
      : copied === "failed"
        ? COPY_STATE_WORDS.failed
        : START_WORDS.copyLink;
  return (
    <Stage
      step="share"
      label={START_WORDS.inviteMembers}
      view={flow.house}
      back={flow.back}
    >
      <Says title={START_WORDS.inviteMembers} />
      {canShare() ? (
        <>
          <Message flow={flow} />
          <LinkCard flow={flow} />
          <Button
            label={START_WORDS.shareLink}
            variant="main"
            wide
            unmet={unmet}
            pending={flow.sharing}
            onClick={flow.share}
          />
          <Aside>
            <Later
              label={copy}
              track={START_WORDS.copyLink}
              held={!hasLink}
              onClick={flow.copy}
            />
          </Aside>
        </>
      ) : (
        <>
          <LinkCard flow={flow} />
          <Button
            label={copy}
            variant="main"
            wide
            track={START_WORDS.copyLink}
            unmet={unmet}
            onClick={flow.copy}
          />
        </>
      )}
    </Stage>
  );
}

const canShare = () => typeof navigator.share === "function";

function Message({ flow }: { flow: FoundFlow }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => growField(field.current), [flow.message]);
  return (
    <Field label={START_WORDS.messageLabel}>
      <TextArea
        ref={field}
        value={flow.message}
        // Its names are all spelled their own way.
        spellCheck={false}
        onChange={(event) => flow.typeMessage(event.target.value)}
      />
    </Field>
  );
}

/** The link, as a chat shows it, where it doesn't push the sending of it away. */
function LinkCard({ flow }: { flow: FoundFlow }) {
  const { accent, letters } = flow.outside;
  const house = useMemo(
    () => linkPicture({ accent, letters }),
    [accent, letters],
  );
  if (useAround().short) return null;
  return (
    <Aside>
      <InviteCard
        house={house}
        invited={
          flow.from
            ? START_WORDS.invited(flow.from, flow.name)
            : START_WORDS.invitedBy(flow.name)
        }
        site={START_WORDS.site}
      />
    </Aside>
  );
}
