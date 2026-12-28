import type { KindTileProps } from "./kind-tile.model";

const onPress = () => {};

export const kindTileStates: Record<string, KindTileProps> = {
  shown: {
    name: "Chapter meeting",
    picture: "gavel",
    dot: "amber",
    on: true,
    onPress,
  },
  hidden: {
    name: "Chapter meeting",
    picture: "gavel",
    dot: "amber",
    on: false,
    onPress,
  },
};
