import type * as RolesPage from "./roles-page";
import type { useRolesDataFrom as UseRolesDataFrom } from "./use-roles-data";

/*
 * For specs only: the chapter, the mocks and the mocked reads that web's
 * Roles and permissions spec (`apps/web/frapp/settings/roles-page.spec.tsx`)
 * and the phone's (`apps/mobile/frapp/settings/roles-screen.spec.tsx`) both
 * build. Nothing here imports a module at run time, so a spec can load it
 * inside `vi.hoisted` and its `vi.mock` factories; `fn` is the spec's own
 * `vi.fn`, passed in so this file needs no test runner.
 */

/** What a spec's mocks read and the mutations they call, set per test. */
export function rolesSpecState<F>(fn: () => F) {
  return {
    offline: false,
    permissions: ["*"] as string[],
    viewer: "u-alex",
    rolesFailed: false,
    rolesPending: false,
    membersFailed: false,
    roles: [] as Record<string, unknown>[],
    tiers: [] as Record<string, unknown>[],
    members: [] as Record<string, unknown>[],
    groups: [] as Record<string, unknown>[],
    updateRole: fn(),
    updateTier: fn(),
    deleteRole: fn(),
    deleteTier: fn(),
    createRole: fn(),
    createTier: fn(),
    setGroup: fn(),
    transfer: fn(),
    refetch: fn(),
  };
}

export type RolesSpecState<F> = ReturnType<typeof rolesSpecState<F>>;

/** The mutations a test resets and resolves before it runs. */
export function rolesSpecMutations<F>(state: RolesSpecState<F>): F[] {
  return [
    state.updateRole,
    state.updateTier,
    state.deleteRole,
    state.deleteTier,
    state.createRole,
    state.createTier,
    state.setGroup,
    state.transfer,
  ];
}

/** A mutation hook's answer, calling `fn`. */
export function specMutation<F>(fn: F) {
  return { mutateAsync: fn, isPending: false };
}

/**
 * The hooks the roles pages write through, keyed by the `@repo/hooks/<file>`
 * a spec mocks: each spread over that module's own exports.
 */
export function rolesHookMocks<F>(state: RolesSpecState<F>, fn: () => F) {
  return {
    "use-roles": {
      useUpdateRole: () => specMutation(state.updateRole),
      useDeleteRole: () => specMutation(state.deleteRole),
      useCreateRole: () => specMutation(state.createRole),
      useTransferPresidency: () => specMutation(state.transfer),
    },
    "use-role-tiers": {
      useUpdateRoleTier: () => specMutation(state.updateTier),
      useReorderRoleTiers: () => specMutation(fn()),
      useDeleteRoleTier: () => specMutation(state.deleteTier),
      useCreateRoleTier: () => specMutation(state.createTier),
    },
    "use-groups": {
      useGroups: () => ({
        data: state.groups,
        isPending: false,
        refetch: fn(),
      }),
      useSetGroupMentionable: () => specMutation(state.setGroup),
    },
  };
}

/**
 * `@repo/hooks/roles-page` with its reads drawn from `state` (through the
 * real `useRolesDataFrom`), and no role step offered.
 */
export function rolesPageMock<F>(
  state: RolesSpecState<F>,
  fn: () => F,
  actual: typeof RolesPage,
  useRolesDataFrom: typeof UseRolesDataFrom,
) {
  const query = (data: unknown, failed = false) => ({
    data: failed || state.rolesPending ? undefined : data,
    isPending: state.rolesPending,
    isError: failed,
    isSuccess: !failed && !state.rolesPending,
    error: failed ? { status: 503 } : null,
    refetch: state.refetch,
  });
  return {
    ...actual,
    useStepRole: () => ({
      canStep: () => false,
      step: fn(),
      pending: false,
    }),
    useRolesPageData: () => {
      const membersQuery = query(state.members, state.membersFailed);
      const data = useRolesDataFrom({
        rolesQuery: query(state.roles, state.rolesFailed) as never,
        tiersQuery: query(state.tiers) as never,
        membersQuery: membersQuery as never,
        permissionsQuery: query({ permissions: state.permissions }) as never,
        viewerUserId: state.viewer,
        vocabulary: undefined,
      });
      return {
        ...data,
        membersQuery,
        holders: actual.roleHolderNames(state.members as never),
      };
    },
  };
}

/** A role row, with neutral defaults. */
export function roleFixture(
  id: string,
  name: string,
  tier: string | null,
  order: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    name,
    tier_id: tier,
    display_order: order,
    permissions: [],
    permission_overrides: {},
    color: null,
    is_system: false,
    system_key: null,
    mentionable: true,
    self_assignable: false,
    ...extra,
  };
}

/** A member holding `roles`. */
export function roleMemberFixture(id: string, name: string, roles: string[]) {
  return {
    id: `m-${id}`,
    user_id: id,
    display_name: name,
    role_ids: roles,
  };
}

/**
 * The chapter both specs start from: Exec board over Chairs, the President
 * and a Vice President, four chairs (Recruitment set apart on
 * `members:view`), and three members. `over` adds fields to a role by id;
 * `groups` is the class years and majors.
 */
export function seedRolesSpec<F>(
  state: RolesSpecState<F>,
  {
    over = {},
    extraRoles = [],
    groups,
  }: {
    over?: Record<string, Record<string, unknown>>;
    extraRoles?: Record<string, unknown>[];
    groups: Record<string, unknown>[];
  },
): void {
  state.offline = false;
  state.permissions = ["*"];
  state.viewer = "u-alex";
  state.rolesFailed = false;
  state.rolesPending = false;
  state.membersFailed = false;
  state.tiers = [
    {
      id: "t-exec",
      name: "Exec board",
      position: 1,
      permissions: ["events:create", "roles:manage"],
      mentionable: true,
    },
    {
      id: "t-chairs",
      name: "Chairs",
      position: 2,
      permissions: ["events:create"],
      mentionable: true,
    },
  ];
  state.roles = [
    roleFixture("r-pres", "President", "t-exec", 0, {
      permissions: ["*"],
      is_system: true,
      system_key: "PRESIDENT",
    }),
    roleFixture("r-vp", "Vice President", "t-exec", 1, over["r-vp"]),
    roleFixture("r-rec", "Recruitment Chair", "t-chairs", 0, {
      permissions: ["events:create", "members:view"],
      permission_overrides: { "members:view": true },
    }),
    roleFixture("r-stew", "Stewardship Chair", "t-chairs", 1),
    roleFixture("r-soc", "Social Chair", "t-chairs", 2),
    roleFixture("r-phil", "Philanthropy Chair", "t-chairs", 3),
    ...extraRoles,
  ];
  state.members = [
    roleMemberFixture("u-alex", "Alex Rivera", ["r-pres"]),
    roleMemberFixture("u-jordan", "Jordan Lee", ["r-vp", "r-rec"]),
    roleMemberFixture("u-casey", "Casey Park", ["r-rec"]),
  ];
  state.groups = groups;
}

/** A class year or major group with members in it. */
export function roleGroupFixture(
  id: string,
  kind: string,
  name: string,
  mentionable: boolean,
  memberIds: string[],
) {
  return { id, kind, name, mentionable, member_ids: memberIds };
}
