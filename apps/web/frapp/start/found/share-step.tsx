"use client";

import { useLayoutEffect, useRef } from "react";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Field, TextArea } from "../../ui/field";
import { growField } from "../../ui/grow-field";
import { Aside, Stage, useAround } from "../stage";
import { Later, Says } from "../words";
import { LinkPicture } from "./link-picture";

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
            variant="main"
            className="fr:w-full"
            unmet={unmet}
            pending={flow.sharing}
            onClick={flow.share}
          >
            {START_WORDS.shareLink}
          </Button>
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
            variant="main"
            className="fr:w-full"
            track={START_WORDS.copyLink}
            unmet={unmet}
            onClick={flow.copy}
          >
            {copy}
          </Button>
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
        className="fr:max-h-field-area"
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
  if (useAround().short) return null;
  return (
    <Aside>
      <div className="fr:flex fr:overflow-hidden fr:rounded-pane fr:border fr:border-line fr:bg-raised">
        <div className="fr:relative fr:min-h-link-picture fr:w-link-picture fr:shrink-0">
          <LinkPicture house={flow.outside} />
        </div>
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:justify-center fr:gap-0.5 fr:px-3.5 fr:py-2.5">
          <p className="fr:m-0 fr:text-label fr:font-semibold fr:wrap-anywhere fr:text-text">
            {flow.from
              ? START_WORDS.invited(flow.from, flow.name)
              : START_WORDS.invitedBy(flow.name)}
          </p>
          <p className="fr:m-0 fr:text-small fr:text-text-faint">
            {START_WORDS.site}
          </p>
        </div>
      </div>
    </Aside>
  );
}
