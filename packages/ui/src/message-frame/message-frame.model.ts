import type { ChatDensity } from "@repo/chat-core/density";
import { replyAnatomy } from "@repo/theme/tokens";

export type MessageFrameProps = {
  density: ChatDensity;
  /** The first of a run of one sender's messages. */
  startsRun?: boolean;
  /** One quiet line that is no one's message: a change in the audit log. */
  quiet?: boolean;
  /** It mentions the viewer. */
  pinged?: boolean;
  /** A jump just landed here: lit for a moment, so the eye finds it. */
  lit?: boolean;
  /** Its menu or its picker is open. */
  held?: boolean;
  /** Nothing in it answers, so a pointer over it changes nothing. */
  still?: boolean;
};

export type MessageLeadProps = Pick<MessageFrameProps, "density" | "quiet">;

/** What draws it: a pointer has more room than a finger's screen. */
type By = "pointer" | "touch";

function spaceOf(
  { density, startsRun, quiet }: MessageFrameProps,
  by: By,
): "start" | "roomy" | "compact" | "bubbles" | "stacked" | "quiet" | undefined {
  if (quiet) return "quiet";
  if (density === "bubbles") return startsRun ? "bubbles" : "stacked";
  if (!startsRun) return undefined;
  if (density === "compact") return "compact";
  return by === "pointer" ? "roomy" : "start";
}

/** A mention's tint outranks a jump's, and a jump's the menu's. */
export function framePicks(props: MessageFrameProps, by: By) {
  const { density, pinged, lit, held, still } = props;
  const marked = lit ? "jump" : held ? "held" : undefined;
  return {
    density,
    space: spaceOf(props, by),
    edge: pinged ? (`${by}Bar` as const) : by,
    fill: pinged ? undefined : marked,
    // A finger has nothing to hover with.
    hover: by === "touch" || pinged || marked || still ? undefined : "row",
  } as const;
}

/**
 * Where a reply's line drops from and its quote starts (`ReplyLine`): in Cozy
 * from the face's center to the words' edge; in Compact, which has no face,
 * from the words' edge to a run past it.
 */
export function replyAnchor(
  density: ChatDensity,
  { face, gap, words }: { face: number; gap: number; words: number },
) {
  return density === "compact"
    ? { from: words, to: words + replyAnatomy.run }
    : { from: face / 2, to: face + gap };
}
