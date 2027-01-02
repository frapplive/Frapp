import { WEB_ADDRESS_PARAMS } from "@repo/validation";

/**
 * Directory's standings, where "ranked 2 of 23" leads: the same list of
 * members, sorted by their points.
 */
export const POINTS_STANDINGS_HREF = `/members?${WEB_ADDRESS_PARAMS.members.sort}=points`;
