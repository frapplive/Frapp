import type {
  FetchInfiniteQueryOptions,
  FetchQueryOptions,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";
import { CHAT_REPORT_QUEUE_PERMISSIONS, can } from "@repo/validation";
import type { SettingsPageId } from "./settings-search";
import type { SettingsPagesContext } from "./settings-pages";
import { chapterGoalsQuery } from "./chapter-goals";
import { chapterLogsQuery } from "./chapter-logs";
import { aiChapterSettingsQuery } from "./use-ai";
import { billingStatusQuery } from "./use-billing";
import { categoriesQuery, chapterChatLevelQuery } from "./use-chat";
import { chapterChatBackgroundQuery } from "./use-chat-background";
import { chatReportsQuery } from "./use-chat-reports";
import { blockListQuery } from "./use-chat-safety";
import { customFieldsQuery } from "./use-custom-fields";
import { discordAuthorLinkQuery } from "./use-discord-author-link";
import { eventTypesQuery } from "./use-event-types";
import type { FrappClient } from "./use-frapp-client";
import { googleCalendarStatusQuery } from "./use-google-calendar";
import { googleDriveStatusQuery } from "./use-google-drive";
import { groupsQuery } from "./use-groups";
import {
  chapterLinksQuery,
  invitableRoleIdsQuery,
  invitedListQuery,
} from "./use-invites";
import { meetingTemplateQuery } from "./use-meetings";
import { chapterRosterQuery, membersQuery } from "./use-members";
import { notificationPreferencesQuery } from "./use-notifications";
import { orgConfigQuery } from "./use-org-config";
import { pledgeClassesQuery } from "./use-pledge-classes";
import { roleTiersQuery } from "./use-role-tiers";
import { rolesQuery } from "./use-roles";
import { rushPipelineQuery, rushSettingsQuery } from "./use-rush-pipeline";
import { semestersQuery } from "./use-semesters";

/**
 * The reads each Settings page makes when it opens, so the window (web) and
 * the lists (phone) can start them before a member gets there (#7605): when
 * Settings opens, and when the pointer rests on a page's row or a finger
 * lands on it. A first visit then usually finds its data already in.
 *
 * Each entry names the same factory the page's own hook reads through, so a
 * read here lands under the key the page reads and never adds an endpoint.
 * Each is gated as the page gates it (its grants, its module's switch), so
 * nothing is asked that the page wouldn't ask. Reads every screen of the
 * shell already holds (you, the chapter, your grants, the AI consent, your
 * settings, the channel list, the roster's names) are left out.
 *
 * Two pages make more reads than the three a screen is meant to need
 * (Members and invites, Roles and permissions); #7605 records them rather
 * than folding them into one endpoint, so they are fixed under the read
 * rule, not hidden here.
 */

/** What decides which reads a page makes for this viewer. */
export type SettingsReadContext = {
  client: FrappClient;
  chapterId: string;
  permissions: SettingsPagesContext["permissions"];
  isModuleEnabled?: SettingsPagesContext["isModuleEnabled"];
};

/** One read to start: under the key the page reads, and how to start it. */
export type SettingsRead = {
  queryKey: QueryKey;
  start: (queryClient: QueryClient) => Promise<void>;
};

/** A single query to start. */
function one<TData, TError, TSelected, TKey extends QueryKey>(
  options: FetchQueryOptions<TData, TError, TSelected, TKey>,
): SettingsRead {
  return {
    queryKey: options.queryKey,
    start: (queryClient) => queryClient.prefetchQuery(options),
  };
}

/** A list's first page to start. */
function firstPage<TData, TError, TSelected, TKey extends QueryKey, TPage>(
  options: FetchInfiniteQueryOptions<TData, TError, TSelected, TKey, TPage>,
): SettingsRead {
  return {
    queryKey: options.queryKey,
    start: (queryClient) => queryClient.prefetchInfiniteQuery(options),
  };
}

/** Roles, tiers and members: Who can on a feature page, and Roles itself. */
function whoCanReads(ctx: SettingsReadContext): SettingsRead[] {
  if (!can("members:view", ctx.permissions)) return [];
  return [
    one(rolesQuery(ctx.client, ctx.chapterId)),
    one(roleTiersQuery(ctx.client, ctx.chapterId)),
    one(membersQuery(ctx.client, ctx.chapterId)),
  ];
}

/** A feature page reads nothing of its own while its module is off. */
function moduleOn(ctx: SettingsReadContext, key: string): boolean {
  return ctx.isModuleEnabled?.(key) ?? false;
}

export const SETTINGS_PAGE_READS: Readonly<
  Record<SettingsPageId, (ctx: SettingsReadContext) => SettingsRead[]>
> = {
  notifications: (ctx) => [
    one(notificationPreferencesQuery(ctx.client, ctx.chapterId)),
    one(chapterChatLevelQuery(ctx.client, ctx.chapterId)),
  ],
  chat: (ctx) => [one(blockListQuery(ctx.client, ctx.chapterId))],
  // Your corners and spacing are read where the app starts.
  appearance: () => [],
  "linked-apps": (ctx) => [
    one(googleCalendarStatusQuery(ctx.client, ctx.chapterId)),
    one(discordAuthorLinkQuery(ctx.client, ctx.chapterId)),
  ],
  intelligence: (ctx) =>
    can("chapter-config:view", ctx.permissions)
      ? [one(aiChapterSettingsQuery(ctx.client, ctx.chapterId))]
      : [],
  // Its sign-in methods come from the auth service, not the API: web's own.
  account: () => [],
  "chapter-profile": (ctx) => [
    ...(can("chapter-config:view", ctx.permissions)
      ? [one(orgConfigQuery(ctx.client, ctx.chapterId))]
      : []),
    one(chapterChatBackgroundQuery(ctx.client, ctx.chapterId)),
  ],
  semester: (ctx) => [one(semestersQuery(ctx.client))],
  billing: (ctx) => [one(billingStatusQuery(ctx.client, ctx.chapterId))],
  roles: (ctx) => [
    ...whoCanReads(ctx),
    ...(can("members:view", ctx.permissions)
      ? [one(groupsQuery(ctx.client, ctx.chapterId))]
      : []),
  ],
  members: (ctx) => {
    const invites = can("members:invite", ctx.permissions);
    return [
      ...(can("chapter-config:view", ctx.permissions)
        ? [one(orgConfigQuery(ctx.client, ctx.chapterId))]
        : []),
      ...(invites
        ? [
            one(invitedListQuery(ctx.client, ctx.chapterId)),
            one(chapterLinksQuery(ctx.client, ctx.chapterId)),
          ]
        : []),
      one(rolesQuery(ctx.client, ctx.chapterId)),
      one(invitableRoleIdsQuery(ctx.client, ctx.chapterId)),
      one(customFieldsQuery(ctx.client, ctx.chapterId)),
      ...(can("members:view", ctx.permissions)
        ? [one(pledgeClassesQuery(ctx.client, ctx.chapterId))]
        : []),
    ];
  },
  "chapter-chat": (ctx) => [
    ...(can("channels:manage", ctx.permissions)
      ? [one(categoriesQuery(ctx.client))]
      : []),
    ...(CHAT_REPORT_QUEUE_PERMISSIONS.every((key) => can(key, ctx.permissions))
      ? [one(chatReportsQuery(ctx.client, ctx.chapterId, "open"))]
      : []),
    ...(can("chapter-config:manage", ctx.permissions)
      ? [one(orgConfigQuery(ctx.client, ctx.chapterId))]
      : []),
    ...whoCanReads(ctx),
  ],
  calendar: (ctx) =>
    moduleOn(ctx, "events")
      ? [one(eventTypesQuery(ctx.client, ctx.chapterId)), ...whoCanReads(ctx)]
      : [],
  meetings: (ctx) =>
    moduleOn(ctx, "meetings")
      ? [
          ...(can("members:view", ctx.permissions) &&
          can("chapter-config:view", ctx.permissions)
            ? [one(meetingTemplateQuery(ctx.client, ctx.chapterId))]
            : []),
          ...whoCanReads(ctx),
        ]
      : [],
  resources: (ctx) =>
    moduleOn(ctx, "documents")
      ? [
          ...(can("chapter_docs:manage", ctx.permissions)
            ? [one(googleDriveStatusQuery(ctx.client, ctx.chapterId))]
            : []),
          ...whoCanReads(ctx),
        ]
      : [],
  "points-and-hours": (ctx) =>
    moduleOn(ctx, "points")
      ? [
          ...(can("chapter-config:view", ctx.permissions)
            ? [
                one(orgConfigQuery(ctx.client, ctx.chapterId)),
                one(chapterGoalsQuery(ctx.client, ctx.chapterId)),
              ]
            : []),
          ...whoCanReads(ctx),
        ]
      : [],
  // The interest form's settings are left to the page: its first read
  // creates the form, which a hover must not do.
  recruitment: (ctx) =>
    moduleOn(ctx, "rush")
      ? [
          ...(can("members:view", ctx.permissions) &&
          can("rush:view", ctx.permissions)
            ? [
                one(rushPipelineQuery(ctx.client, ctx.chapterId)),
                one(rushSettingsQuery(ctx.client, ctx.chapterId)),
              ]
            : []),
          ...whoCanReads(ctx),
        ]
      : [],
  "chapter-intelligence": (ctx) =>
    can("chapter-config:view", ctx.permissions)
      ? [one(aiChapterSettingsQuery(ctx.client, ctx.chapterId))]
      : [],
  logs: (ctx) =>
    can("chapter-config:view", ctx.permissions) &&
    can("members:view", ctx.permissions)
      ? [
          firstPage(chapterLogsQuery(ctx.client, ctx.chapterId)),
          one(chapterRosterQuery(ctx.client, ctx.chapterId)),
        ]
      : [],
  reports: (ctx) =>
    can("chapter-config:view", ctx.permissions)
      ? [one(orgConfigQuery(ctx.client, ctx.chapterId))]
      : [],
};

/** What the device says about its connection, where it says anything. */
export type ConnectionHint = {
  saveData?: boolean;
  effectiveType?: string;
};

/**
 * Whether to fetch ahead on this connection: not when the member asked to
 * save data, nor on a 2G-class link where a guess would slow what they did
 * ask for. A device that says nothing is warmed.
 */
export function mayWarm(
  connection: ConnectionHint | null | undefined,
): boolean {
  if (!connection) return true;
  if (connection.saveData) return false;
  return !["slow-2g", "2g"].includes(connection.effectiveType ?? "");
}

/**
 * Starts a page's reads, each kept fresh for its own `staleTime`, so one
 * already in the cache is not asked again. Errors are dropped: the page asks
 * again when it opens and shows its own state.
 */
export function warmSettingsPage(
  queryClient: QueryClient,
  ctx: SettingsReadContext,
  id: SettingsPageId,
  connection?: ConnectionHint | null,
): void {
  if (!mayWarm(connection)) return;
  for (const read of SETTINGS_PAGE_READS[id](ctx)) {
    void read.start(queryClient);
  }
}
