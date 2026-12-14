import { modulePermissions } from "./module-settings";

/**
 * For specs only: what web's Chapter › Chat spec
 * (`apps/web/frapp/settings/chapter-chat-page.spec.tsx`) and the phone's
 * (`apps/mobile/frapp/settings/chapter-chat-screen.spec.tsx`) both build:
 * the channels, a report, and the `@repo/hooks` stand-ins each spec's
 * `vi.mock` factory spreads over the real module. A `.ts` file, like
 * `rush-fixtures.ts`, so the apps' specs can import it
 * (`@repo/hooks/chapter-chat-fixtures`); no product code does.
 *
 * A `vi.mock` factory is hoisted above the spec's imports, so a factory
 * that uses `chapterChatHookMocks` imports this file inside itself
 * (`await import(...)`).
 */

export const GENERAL_CHANNEL = { id: "c1", name: "general", type: "PUBLIC" };
export const ANNOUNCEMENTS_CHANNEL = {
  id: "c2",
  name: "announcements",
  type: "PUBLIC",
  is_read_only: true,
};

/** An open spam report on Devin Okafor's message, an hour old. */
export function chatReportFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "r1",
    chapter_id: "ch",
    message_id: "m1",
    channel_id: "c1",
    reported_content: "buy my crypto",
    reported_sender_id: "u1",
    reported_author_name: null,
    reason: "spam",
    details: null,
    status: "open",
    created_at: "2026-12-09T11:00:00Z",
    resolved_at: null,
    resolved_by: null,
    reported_attachments: [],
    ...overrides,
  };
}

/**
 * The spec's shared state, held in its `vi.hoisted` block. The functions
 * are the spec's own `vi.fn()`s, typed loosely because a mock factory's
 * return is never checked against the module it stands in for.
 */
export interface ChapterChatSpecState {
  permissions: string[];
  /** False while the viewer's permissions are still loading; default true. */
  permissionsLoaded?: boolean;
  modules: Record<string, boolean>;
  setModule: unknown;
  setTier: unknown;
  channels: unknown[] | undefined;
  reports: Record<string, unknown[] | undefined>;
  reportsError?: boolean;
  /** Every `useChatReports` call, to prove a viewer is never asked for more. */
  reportsAsked: { status: string; enabled: boolean; channel?: string }[];
  resolve: unknown;
  remove: unknown;
  /** The stored birthday posts channel; default none. */
  birthday?: string | null;
  patch: unknown;
}

const TIERS = [
  { id: "t1", name: "Exec board", permissions: ["polls:create"] },
  { id: "t2", name: "Members", permissions: [] },
];

/**
 * The hooks both pages read, standing in for `@repo/hooks`'s own. `fn` is
 * `vi.fn`, for the callbacks no spec asserts on.
 */
export function chapterChatHookMocks(
  state: ChapterChatSpecState,
  fn: () => unknown,
) {
  const loaded = () => state.permissionsLoaded !== false;
  return {
    useFeatureModule: (module?: { key: string }) => ({
      ready: true,
      on: module ? state.modules[module.key] !== false : true,
      canManage: state.permissions.includes("*"),
      pending: false,
      set: state.setModule,
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: fn(),
      hues: new Map(),
      rowsFor: (key: string) =>
        modulePermissions(key).map((entry) => ({
          permission: entry.permission,
          label: entry.label,
          description: entry.description,
          value: "Exec board",
        })),
      viewOf: () => ({
        canEdit: true,
        tiers: TIERS.map((tier) => ({
          tier,
          held: tier.permissions.length > 0,
          reason: null,
          pending: false,
        })),
        rolesApart: [],
        addable: [],
        tierHeading: "Tiers",
        keptNote: "",
        setTier: state.setTier,
        takeAway: fn(),
        add: fn(),
      }),
    }),
    useMyPermissions: () => ({
      data: loaded() ? { permissions: state.permissions } : undefined,
    }),
    usePermissionList: () => (loaded() ? state.permissions : []),
    useChannels: () => ({
      data: state.channels,
      isError: false,
      refetch: fn(),
    }),
    useChatReports: (status: string, channel?: string, enabled = true) => {
      state.reportsAsked.push(
        channel ? { status, enabled, channel } : { status, enabled },
      );
      return {
        data: enabled ? state.reports[status] : undefined,
        isError: state.reportsError ?? false,
        isPaused: false,
        error: new TypeError("Failed to fetch"),
        refetch: fn(),
      };
    },
    useChatReportAttachments: (_id: string, enabled: boolean) =>
      enabled
        ? {
            isPending: false,
            isError: false,
            data: [
              {
                filename: "flyer.pdf",
                content_type: "application/pdf",
                byte_size: 2048,
                download_url: "https://files.example/flyer.pdf",
              },
            ],
            refetch: fn(),
          }
        : {
            isPending: true,
            isError: false,
            data: undefined,
            refetch: fn(),
          },
    useResolveChatReport: () => ({ mutateAsync: state.resolve }),
    useRemoveReportedMessage: () => ({ mutateAsync: state.remove }),
    useMemberDisplayNames: () => ({
      nameFor: (id: string) => ({ u1: "Devin Okafor" })[id] ?? null,
    }),
    useNow: () => Date.parse("2026-12-09T12:00:00Z"),
    useOrgConfig: () => ({
      data: { birthday_channel_id: state.birthday ?? null },
      isError: false,
    }),
    usePatchOrgConfig: () => ({ mutateAsync: state.patch }),
    usePendingConfigKeys: () => new Set(),
  };
}
