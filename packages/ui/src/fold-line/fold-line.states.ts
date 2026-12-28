import type { FoldLineProps } from "./fold-line.model";

const onPress = () => {};

export const foldLineStates: Record<string, FoldLineProps> = {
  "more to show": {
    label: "Show 3 more",
    track: "Show more",
    open: false,
    onPress,
  },
  "all of it shown": {
    label: "Show less",
    track: "Show less",
    open: true,
    onPress,
  },
  "in a sidebar": {
    label: "2 reminders set",
    track: "Reminders",
    open: false,
    symbol: "remind",
    small: true,
    onPress,
  },
};
