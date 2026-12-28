import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { COUNCIL_INVITE_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { Stage } from "../stage";
import { Later } from "@repo/ui/phone/start-later";
import { Says } from "../words";

/**
 * Whether to join the council that invited the chapter (#9071). "Not now"
 * leaves the invite in Needs you.
 */
export function CouncilStep({ flow }: { flow: FoundFlow }) {
  const { council } = flow;
  if (!council) return null;
  return (
    <Stage step="council" label={council.title} view={flow.house}>
      <Says title={council.title} line={council.sees} />
      <Button
        wide
        variant="main"
        label={COUNCIL_INVITE_WORDS.join}
        onPress={council.join}
      />
      <Later label={COUNCIL_INVITE_WORDS.later} onPress={council.notNow} />
    </Stage>
  );
}
