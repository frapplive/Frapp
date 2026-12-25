/**
 * The query key `useWaitingCouncilInvites` caches a person's invites from
 * councils under. Its own module so setting a chapter up (`use-chapters`),
 * which can use one, needn't import the council's side.
 */
export const WAITING_COUNCIL_INVITES_KEY = ["waiting-council-invites"] as const;
