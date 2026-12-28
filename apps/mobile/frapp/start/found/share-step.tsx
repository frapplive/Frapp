import { useMemo } from "react";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { linkPicture } from "@repo/house-scene/link-picture";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { Field, TextArea } from "@repo/ui/phone/field";
import { InviteCard } from "@repo/ui/phone/invite-card";
import { Aside, Stage } from "../stage";
import { Later } from "@repo/ui/phone/start-later";
import { Says } from "../words";

/**
 * Inviting the members: what the founder says, already written, the link as it
 * will look where it is sent, and the phone's own share sheet to send it with.
 */
export function ShareStep({ flow }: { flow: FoundFlow }) {
  const { copied } = flow;
  const { accent, letters } = flow.outside;
  const house = useMemo(
    () => linkPicture({ accent, letters }),
    [accent, letters],
  );
  return (
    <Stage
      step="share"
      label={START_WORDS.inviteMembers}
      view={flow.house}
      back={flow.back}
    >
      <Says title={START_WORDS.inviteMembers} />
      <Field label={START_WORDS.messageLabel}>
        <TextArea
          value={flow.message}
          // Its names are all spelled their own way. An iPhone stops underlining
          // them for the one, and Android only for the other.
          spellCheck={false}
          autoCorrect={false}
          onChangeText={flow.typeMessage}
        />
      </Field>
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
      <Button
        wide
        variant="main"
        label={START_WORDS.shareLink}
        unmet={flow.hasLink ? null : START_WORDS.linkNotReady}
        pending={flow.sharing}
        onPress={flow.share}
      />
      <Aside>
        <Later
          label={
            copied === "copied"
              ? START_WORDS.copied
              : copied === "failed"
                ? COPY_STATE_WORDS.failed
                : START_WORDS.copyLink
          }
          track={START_WORDS.copyLink}
          held={!flow.hasLink}
          onPress={flow.copy}
        />
      </Aside>
    </Stage>
  );
}
