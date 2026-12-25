"use client";

import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { COUNCIL_INVITE_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Stage } from "../stage";
import { Later, Says } from "../words";

/**
 * Whether to join the council that invited the chapter (#9071). The browser's
 * Back is "Not now", which leaves the invite in Needs you.
 */
export function CouncilStep({ flow }: { flow: FoundFlow }) {
  const { council } = flow;
  if (!council) return null;
  return (
    <Stage
      step="council"
      label={council.title}
      view={flow.house}
      browserBack={council.notNow}
    >
      <Says title={council.title} line={council.sees} />
      <Button variant="main" className="fr:w-full" onClick={council.join}>
        {COUNCIL_INVITE_WORDS.join}
      </Button>
      <Later label={COUNCIL_INVITE_WORDS.later} onClick={council.notNow} />
    </Stage>
  );
}
