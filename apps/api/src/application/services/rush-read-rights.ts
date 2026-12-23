import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';

/** What a member's permissions let them read of recruitment. */
export interface RushReadRights {
  /** `rush:view` */
  seesProspects: boolean;
  /** `rush:view_results`: rating averages. */
  seesRatings: boolean;
  /** `rush:run_vote`, which also reads a settled vote's count. */
  runsVotes: boolean;
}

export function rushReadRights(permissions: readonly string[]): RushReadRights {
  const holds = (permission: string) =>
    permissions.includes(WILDCARD) || permissions.includes(permission);
  return {
    seesProspects: holds(SystemPermissions.RUSH_VIEW),
    seesRatings: holds(SystemPermissions.RUSH_VIEW_RESULTS),
    runsVotes: holds(SystemPermissions.RUSH_RUN_VOTE),
  };
}
