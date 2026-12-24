"use client";

import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Stage } from "../stage";
import { Later, Says } from "../words";

/**
 * The chapter is on Frapp: every light on, and a frame up for each member. The
 * browser's Back goes into it, there being nothing left to go back to.
 */
export function ReadyStep({ flow }: { flow: FoundFlow }) {
  const title = START_WORDS.isReady(flow.name);
  return (
    <Stage
      step="ready"
      label={title}
      view={flow.house}
      browserBack={flow.enter}
    >
      <Says title={title} />
      <Button variant="main" className="fr:w-full" onClick={flow.invite}>
        {START_WORDS.inviteMembers}
      </Button>
      <Later label={START_WORDS.later} onClick={flow.enter} />
    </Stage>
  );
}
