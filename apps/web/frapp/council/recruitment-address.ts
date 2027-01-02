import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { PAGE_PATHS } from "../shell/pages";

const P = WEB_ADDRESS_PARAMS.councilRecruitment;

/** A season asked for by name, or `null` for the one that matters now. */
type Season = string | null;

/** A candidate on a council's list, in the season they are read in. */
export const candidateAddress = (id: string, season: Season): string =>
  addressWith(PAGE_PATHS.councilRecruitment, {
    [P.season]: season,
    [P.candidate]: id,
  });

/** A member chapter's recruiting in that season. */
export const recruitingChapterAddress = (id: string, season: Season): string =>
  addressWith(PAGE_PATHS.councilRecruitment, {
    [P.season]: season,
    [P.chapter]: id,
  });

/** The council's own sign-up form. */
export const COUNCIL_FORM_ADDRESS = addressWith(PAGE_PATHS.councilRecruitment, {
  [P.form]: "1",
});
