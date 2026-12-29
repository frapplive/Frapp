import { directFixture } from "@repo/hooks/shared-conversation-fixtures";
import type { OutsideChannel } from "@repo/hooks/shared-conversations";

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
