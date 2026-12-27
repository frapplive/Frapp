import type { MovedIn } from "@repo/hooks";
import { JOIN_WORDS } from "@repo/validation";
import { Face } from "@repo/ui/web/face";

/**
 * "Jordan Reyes moved in" (`M-Join` 5, Cutover 4.2 #6560): a member who
 * joined lately, in the chapter's default channel, drawn as a room of the
 * house: their face in a lit room, and the line beside it. Drawn from the
 * member's `joined_at` (`movedInArrivals`), never stored as a message, so
 * nobody can reply to it, react to it or report it.
 */
export function MovedInTile({ arrival }: { arrival: MovedIn }) {
  return (
    <div
      role="listitem"
      data-moved-in={arrival.id}
      className="fr:my-2 fr:flex fr:items-center fr:gap-3 fr:self-start fr:rounded-group fr:border fr:border-line fr:bg-raised fr:py-2 fr:pr-4 fr:pl-2"
    >
      <span className="fr:grid fr:size-face-large fr:shrink-0 fr:place-items-center fr:rounded-tile fr:border fr:border-house-lit-edge fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:shadow-room-glow">
        <Face name={arrival.name} src={arrival.photo} size="small" />
      </span>
      <span className="fr:text-label fr:font-semibold fr:text-text">
        {JOIN_WORDS.movedIn(arrival.name)}
      </span>
    </div>
  );
}
