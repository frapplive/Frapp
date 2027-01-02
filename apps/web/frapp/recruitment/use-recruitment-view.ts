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
  "board" | "list" | "summary" | "signups" | "bounties";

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
  summary: { view: "summary" },
  signups: { view: "signups" },
  // Where a push about a bounty claim leads (#9507).
  [RUSH_BOUNTIES_VIEW]: { view: "bounties" },
} satisfies Record<RecruitmentAsk, Asked> & Record<string, Asked>;

/**
 * Which view of Recruitment is open and what narrows it.
 *
 * Board or List is remembered on each device, and the search and filters for
 * as long as the app is open. Summary, Sign-ups, Bounties, and the people
 * "3 joined", "12 closed" and Give to recruiters show are a step in the
 * address (`view=`), so a reload stays on them and Back takes them off.
 *
 * A filter the address sets is the member's own once they go on from it: they
 * change it, or open another view while its people are the only ones shown.
 * "3 joined" and "12 closed" are a look past the open ones, and going on to
 * another view ends it.
 */
export function useRecruitmentView(has: { bounties: boolean }) {
  const { push, replace } = useAddress();
  const at = useSearchParams().get(VIEW_PARAM);
  const named = at !== null && Object.hasOwn(ASKED, at) ? ASKED[at] : undefined;
  const asked = named?.view === "bounties" && !has.bounties ? undefined : named;
  const cameBack = useCameBack();
  const [layout, setLayout] = useListLayout("rush");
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
  const view = asked?.view ?? laidOut;
  const picksOver = (own: RushFilterPicks): RushFilterPicks => ({
    ...(asked?.alone ? RUSH_NO_FILTERS : own),
    ...asked?.picks,
  });
  const picks = picksOver(kept);
  /**
   * Makes what is on show the member's own. Over their latest picks: Clear all
   * changes each filter in one tick, before the page is drawn again.
   */
  const keep = (patch: Partial<RushFilterPicks> = {}) =>
    setKept((own) => ({ ...picksOver(own), ...patch }));

  const layOut = (next: RecruitmentView) =>
    setLayout(next === "board" ? "grid" : "list");
  const goTo = (name: string | null) => {
    if (name === at) return;
    if (asked?.alone) keep();
    push({ [VIEW_PARAM]: name });
  };
  const setView = (next: RecruitmentView) => {
    const remembered = next === "board" || next === "list";
    if (remembered) layOut(next);
    goTo(remembered ? null : next);
  };
  const pick = (patch: Partial<RushFilterPicks>) => {
    const changesAsked =
      asked?.picks &&
      (asked.alone || Object.keys(patch).some((name) => name in asked.picks!));
    if (!changesAsked) {
      setKept((current) => ({ ...current, ...patch }));
      return;
    }
    keep(patch);
    layOut(view);
    replace({ [VIEW_PARAM]: null });
  };

  return {
    view,
    setView,
    picks,
    pick,
    query,
    setQuery,
    /** Shows these people, a step Back undoes. */
    show: (ask: RecruitmentAsk) => goTo(ask),
  };
}
