import type { TicketColour } from "@repo/theme/paper";
import type { PictureName } from "@repo/theme/pictures";

export type KindTileProps = {
  name: string;
  picture: PictureName;
  dot: TicketColour;
  /** It shows on the calendar. */
  on: boolean;
  onPress: () => void;
};

export const KIND_TILE_TRACK = "Calendar kind";

export const kindTilePicks = ({
  dot,
  on,
}: Pick<KindTileProps, "dot" | "on">) => ({
  state: on ? undefined : ("off" as const),
  dot: { dot, fill: on ? dot : undefined },
});
