import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { Stage } from "../stage";
import { Later } from "@repo/ui/phone/start-later";
import { Says } from "../words";

/** The chapter is on Frapp: every light on, and a frame up for each member. */
export function ReadyStep({ flow }: { flow: FoundFlow }) {
  const title = START_WORDS.isReady(flow.name);
  return (
    <Stage step="ready" label={title} view={flow.house}>
      <Says title={title} />
      <Button
        wide
        variant="main"
        label={START_WORDS.inviteMembers}
        onPress={flow.invite}
      />
      <Later label={START_WORDS.later} onPress={flow.enter} />
    </Stage>
  );
}
