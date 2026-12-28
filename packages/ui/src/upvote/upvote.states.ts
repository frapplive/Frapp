import type { UpvoteProps } from "./upvote.model";

const onPress = () => {};

export const upvoteStates: Record<string, UpvoteProps> = {
  "not yours yet": { count: 12, yours: false, onPress },
  "one of them is yours": { count: 13, yours: true, onPress },
  "past a thousand": { count: 1204, yours: false, onPress },
};
