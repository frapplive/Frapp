"use client";

import {
  RUSH_CLOSED_STAGES,
  RUSH_JOINED,
  RUSH_NO_FILTERS,
  RUSH_NO_OWNER,
  type RushFilterPicks,
} from "@repo/hooks/rush-filter-rows";
import { useKeptView } from "@repo/hooks/kept-view";
import { useListLayout } from "@repo/hooks/list-layout";
import { useSearchParams } from "@repo/ui/web/page-move";
import { RUSH_BOUNTIES_VIEW, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useAddress, useCameBack } from "../shell/use-address";

const VIEW_PARAM = WEB_ADDRESS_PARAMS.rush.view;
/** The Follow-up filter, `/rush?view=follow-up` (#7713). */
const FOLLOW_UP = "follow-up";

export type RecruitmentView =
  | "board"
  | "list"
  | "summary"
  | "signups"
  | "bounties";

/** People the page is asked to show, on top of how it was left. */
export type RecruitmentAsk = "joined" | "closed" | "unowned";

type Asked = {
  /** The view it is shown in; left out, Board or List as the member has it. */
  view?: RecruitmentView;
  picks?: Partial<RushFilterPicks>;
  /** Its people and no others, whatever else the member filters by. */
  alone?: boolean;
};

/** What each `view=` shows. Board doesn't draw who joined or is closed. */
const ASKED: Readonly<Record<string, Asked>> = {
  joined: { view: "list", picks: { stage: RUSH_JOINED } },
  closed: { view: "list", picks: { stage: RUSH_CLOSED_STAGES } },
  unowned: { view: "list", picks: { owner: RUSH_NO_OWNER }, alone: true },
  [FOLLOW_UP]: { picks: { followUp: true }, alone: true },
  signups: { view: "signups" },
  // Where a push about a bounty claim leads (#9507).
  [RUSH_BOUNTIES_VIEW]: { view: "bounties" },
} satisfies Record<RecruitmentAsk, Asked> & Record<string, Asked>;

/**
 * Which view of Recruitment is open and what narrows it.
 *
 * Board or List is remembered on each device, and the rest for as long as the
 * app is open. "3 joined", "12 closed" and Give to recruiters are a step in
 * the address over that (`view=`), so Back takes them off and the page is as
 * it was. Changing what one of them set makes it the member's own.
 */
export function useRecruitmentView(has: { bounties: boolean }) {
  const { push, replace } = useAddress();
  const at = useSearchParams().get(VIEW_PARAM);
  const named = at !== null && Object.hasOwn(ASKED, at) ? ASKED[at] : undefined;
  const asked =
    named?.view === "bounties" && !has.bounties ? undefined : named;
  const cameBack = useCameBack();
  const [layout, setLayout] = useListLayout("rush");
  // Looks at the whole pipeline and not layouts, so no device keeps them.
  const [keptLook, setLook] = useKeptView<
    "summary" | "signups" | "bounties" | null
  >("recruitment:look", null);
  const look = keptLook === "bounties" && !has.bounties ? null : keptLook;
  const [query, setQuery] = useKeptView(
    "recruitment:search",
    "",
    // Words typed before would hide whoever the link is about.
    !cameBack && at === FOLLOW_UP ? "" : undefined,
  );
  const [kept, setKept] = useKeptView<RushFilterPicks>(
    "recruitment:filters",
    RUSH_NO_FILTERS,
  );

  const laidOut = layout === "grid" ? "board" : "list";
  const view = asked ? (asked.view ?? laidOut) : (look ?? laidOut);
  const picks = {
    ...(asked?.alone ? RUSH_NO_FILTERS : kept),
    ...asked?.picks,
  };

  const setView = (next: RecruitmentView) => {
    if (next === "board" || next === "list") {
      setLook(null);
      setLayout(next === "board" ? "grid" : "list");
    } else {
      setLook(next);
    }
    if (asked) replace({ [VIEW_PARAM]: null });
  };
  const pick = (patch: Partial<RushFilterPicks>) => {
    const changesAsked =
      asked?.picks &&
      (asked.alone || Object.keys(patch).some((name) => name in asked.picks!));
    if (!changesAsked) {
      setKept((current) => ({ ...current, ...patch }));
      return;
    }
    setKept({ ...picks, ...patch });
    setView(view);
  };

  return {
    view,
    setView,
    picks,
    pick,
    query,
    setQuery,
    /** Shows these people, a step Back undoes. */
    show: (ask: RecruitmentAsk) => push({ [VIEW_PARAM]: ask }),
  };
}
