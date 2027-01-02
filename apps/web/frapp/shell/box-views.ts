import type { OpenBox } from "./box";
import { view, type View } from "./page-code";

/** What each box over the page draws, fetched ahead as the pages are. */
type BoxOf<Kind extends OpenBox["kind"]> = Extract<
  OpenBox,
  { kind: Kind }
>;

const nothing = () => null;

export const BOXES = {
  person: view<{ box: BoxOf<"person"> }>(
    () =>
      import("../directory/member-popout").then((file) => file.MemberPopout),
    nothing,
  ),
  invite: view<{ box: BoxOf<"invite"> | null }>(
    () => import("../directory/invite-box").then((file) => file.InviteBox),
    nothing,
  ),
  "log-hours": view<{ box: BoxOf<"log-hours"> | null }>(
    () =>
      import("../profile/log-hours-dialog").then((file) => file.LogHoursBox),
    nothing,
  ),
} satisfies { [Kind in OpenBox["kind"]]: View<{ box: BoxOf<Kind> }> | object };

/** Their code, for what gets every page ready. */
export const boxCode = (kind: OpenBox["kind"]): (() => Promise<unknown>) =>
  BOXES[kind].warm;

export const ALL_BOXES = Object.values(BOXES).map(({ warm }) => warm);
