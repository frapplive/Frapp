/*
 * What both apps' Members and invites specs (web's `members-page.spec` and
 * the phone's `members-screen.spec`) build alike: an officer's permissions,
 * the rows they seed, and the hooks they mock the same way. Each spec keeps
 * its own assertions and the mocks that differ.
 */

type Fn = (...args: never[]) => unknown;

/** An officer who sees every row of the page. */
export const MEMBERS_OFFICER_PERMISSIONS = [
  "chapter-config:view",
  "chapter-config:manage",
  "members:invite",
  "members:view",
  // Seeded wherever roles:manage is (#6529); the Pledge class page opens on it.
  "members:order",
  "roles:manage",
];

/** A text member field, as `useCustomFields` reads one. */
function memberFieldFixture(id: string, label: string, sort: number) {
  return {
    id,
    key: label.toLowerCase(),
    label,
    type: "text",
    required: false,
    sensitive: false,
    visibility: "chapter",
    sort,
    options: null,
  };
}

/** A roster member as the pledge class pages read one. */
export function classMemberFixture(
  id: string,
  name: string,
  pledge_class_id: string | null,
  order_number: number | null,
) {
  return {
    id,
    user_id: `u-${id}`,
    display_name: name,
    pledge_class_id,
    order_number,
  };
}

/** The member fields and pledge classes both specs start from. */
export function membersSeedFixture() {
  return {
    fields: [
      memberFieldFixture("f1", "Hometown", 0),
      memberFieldFixture("f2", "Shirt size", 1),
    ],
    classes: [
      { id: "c1", name: "Spring 2026" },
      { id: "c2", name: "Fall 2026" },
    ],
  };
}

/**
 * The hooks both specs mock alike, reading `state` when called; `fn` makes
 * a stand-in (`vi.fn`) for a call a spec doesn't watch. Import it inside the
 * `vi.mock` factory (`await import(...)`), which is hoisted.
 */
export function membersHookMocks(
  state: {
    config: Record<string, unknown> | undefined;
    configFailed: boolean;
    refetchConfig: Fn;
    patch: Fn;
    pendingKeys?: Set<string>;
    joinOn: boolean | null;
    /** The links' read failed: pair it with a `joinOn` of null. */
    joinFailed?: boolean;
    refetchLinks?: Fn;
    joinLinks?: unknown[];
    turn: Fn;
    fields: Record<string, unknown>[] | undefined;
    classes: { id: string; name: string }[] | undefined;
    moveClass?: Fn;
    members: Record<string, unknown>[] | undefined;
    assign?: Fn;
    createClass: Fn;
    deleteClass?: Fn;
    renameClass?: Fn;
    /** The chapter's groups, a class's @mention switch among them. */
    groups?: Record<string, unknown>[];
    setMentionable?: Fn;
  },
  fn: () => Fn,
) {
  const mutation = (mutateAsync: Fn) => ({ mutateAsync, isPending: false });
  return {
    useOrgConfig: () => ({
      data: state.configFailed ? undefined : state.config,
      isError: state.configFailed,
      error: { status: 500 },
      refetch: state.refetchConfig,
    }),
    usePatchOrgConfig: () => mutation(state.patch),
    usePendingConfigKeys: () => state.pendingKeys ?? new Set(),
    // `useNicknamesSetting` over the same config and PATCH (#8231).
    useNicknamesSetting: () => ({
      status: state.configFailed
        ? ("error" as const)
        : state.config
          ? ("ready" as const)
          : ("loading" as const),
      on: state.config?.nicknames_enabled !== false,
      pending: state.pendingKeys?.has("nicknames_enabled") ?? false,
      set: async (on: boolean) => {
        await (state.patch as (body: unknown) => unknown)({
          nicknames_enabled: on,
        });
        return true;
      },
    }),
    useJoinLink: () => ({
      read: {
        isError: state.joinFailed ?? false,
        error: { status: 500 },
        refetch: state.refetchLinks ?? fn(),
      },
      links: state.joinLinks ?? [],
      on: state.joinOn,
      canMake: true,
      pending: false,
      turn: state.turn,
    }),
    useInviteRoleChoices: () => ({ choices: [], defaultRole: undefined }),
    useChapterColor: () => "#5C2A9D",
    useCustomFields: () => ({ data: state.fields }),
    useClassWords: () => ({
      classTerm: "Pledge class",
      orderTerm: "Fraternal order",
    }),
    usePledgeClasses: () => ({ data: state.classes, isError: false }),
    usePledgeClassOrder: () => ({
      read: { data: state.classes, isError: false, refetch: fn() },
      classes: state.classes ?? [],
      saving: false,
      move: state.moveClass ?? fn(),
    }),
    useMembers: () => ({
      data: state.members,
      isError: false,
      refetch: fn(),
    }),
    useAssignPledgeClasses: () => mutation(state.assign ?? fn()),
    useCreatePledgeClass: () => mutation(state.createClass),
    useDeletePledgeClass: () => mutation(state.deleteClass ?? fn()),
    useRenamePledgeClass: () => mutation(state.renameClass ?? fn()),
    useGroups: () => ({ data: state.groups ?? [] }),
    useSetGroupMentionable: () => mutation(state.setMentionable ?? fn()),
  };
}

/** The member field writes (`use-custom-fields`), mocked for both specs. */
export function memberFieldWriteMocks(state: {
  updateField: Fn;
  createField: Fn;
  deleteField: Fn;
}) {
  const mutation = (mutateAsync: Fn) => ({ mutateAsync, isPending: false });
  return {
    useUpdateCustomField: () => mutation(state.updateField),
    useCreateCustomField: () => mutation(state.createField),
    useDeleteCustomField: () => mutation(state.deleteField),
  };
}
