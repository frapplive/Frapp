import {
  directFixture,
  sharedGroupFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import type {
  OutsideChannel,
  OutsideGroupChannel,
} from "@repo/hooks/shared-conversations";

/** A conversation with Kai Reyes of Delta Nu Rho, as every list of them has it. */
export const outsideRow = (
  id: string,
  over: Partial<OutsideChannel> = {},
): OutsideChannel => ({
  ...directFixture(id),
  name: "Kai Reyes",
  member_ids: ["kai"],
  display_order: 0,
  ...over,
});

/** The group of `sharedGroupFixture`, as every list of them has it. */
export const groupRow = (
  id: string,
  over: Partial<OutsideGroupChannel> = {},
): OutsideGroupChannel => ({
  ...sharedGroupFixture(id),
  name: "",
  member_ids: ["kai", "reid"],
  display_order: 0,
  ...over,
});
