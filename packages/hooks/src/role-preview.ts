import { READ_METHODS } from "@repo/validation/read-methods";

/**
 * "View as a role" (#4072), the rules both apps keep: what a preview is,
 * whose chapter it belongs to, and which writes it turns away. Each app
 * holds the running preview in its own store (web's
 * `apps/web/lib/stores/role-preview-store.ts`, the phone's
 * `apps/mobile/lib/role-preview-store.ts`) and refuses writes in its own
 * client (`frapp-client-provider.tsx`, `lib/frapp-client.tsx`) through
 * {@link refuseWritesWhilePreviewing}. The screens read the previewed
 * permissions through `PermissionPreviewProvider` (`./permission-preview`).
 *
 * The refusal is the client's only: the API still answers as the officer,
 * so a preview is for looking, never a security boundary.
 */

/** A preview in progress: kept in memory only, so a restart is always the officer's own view. */
export type RolePreview = {
  /** The chapter the preview belongs to; another chapter ends it. */
  chapterId: string;
  roleId: string;
  roleName: string;
  /** What a member holding only this role ends up with. */
  permissions: readonly string[];
  /** Where Exit goes back to: the role's page the preview started from. */
  returnTo: string;
};

/** The preview for the active chapter, or `null`. */
export function activePreview(
  preview: RolePreview | null,
  activeChapterId: string | null,
): RolePreview | null {
  return preview && preview.chapterId === activeChapterId ? preview : null;
}

/**
 * Writes a preview still lets through: the bookkeeping the app does on its
 * own while the officer reads (marking a channel, a thread, Activity, a
 * nudge or a notification read or seen, registering this device for
 * pushes, the What's new marker, product analytics, what the app recorded
 * about its own use), the officer's own
 * work that keeps running underneath the preview (a minutes recording's
 * live marker), and leaving the new Frapp's preview switch. They change
 * nothing a preview is meant to show, and refusing them would leave unread
 * badges stuck or trap the officer. Anything else is something the officer did, and a
 * preview is for looking.
 */
const BOOKKEEPING_WRITES = [
  /\/v1\/channels\/[^/]+\/read$/,
  /\/v1\/channels\/[^/]+\/threads\/[^/]+\/read$/,
  /\/v1\/activity\/(reads|unread-since|card\/seen)$/,
  /\/v1\/nudges\/[^/]+\/seen$/,
  /\/v1\/notifications\/(read|[^/]+\/read)$/,
  /\/v1\/push-tokens(\/[^/]+)?$/,
  /\/v1\/users\/me\/(whats-new|new-frapp)$/,
  /\/v1\/analytics\/events$/,
  /\/v1\/rows$/,
  /\/v1\/meetings\/[^/]+\/live-recording$/,
];

/**
 * Reads sent as a POST because their list doesn't fit an address. Refused,
 * every event card in a conversation stayed a bare "Event" for the whole
 * preview (#8816).
 */
const POSTED_READS = [/\/v1\/frapp-links\/resolve$/];

export function isPreviewBlockedWrite(method: string, url: string): boolean {
  if (READ_METHODS.has(method.toUpperCase())) return false;
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }
  return ![...BOOKKEEPING_WRITES, ...POSTED_READS].some((pattern) =>
    pattern.test(path),
  );
}

/** The code the refusal carries; `@repo/validation`'s `errorCopy` words it. */
export const ROLE_PREVIEW_REFUSAL_CODE = "client.role_preview";

/**
 * The client middleware that answers a write the officer starts during a
 * preview with a refusal, so it never reaches the API. `running` is read
 * per request, so starting or ending a preview needs no new client.
 */
export function refuseWritesWhilePreviewing(running: () => boolean) {
  return {
    onRequest({ request }: { request: Request }): Response | undefined {
      if (!running() || !isPreviewBlockedWrite(request.method, request.url)) {
        return undefined;
      }
      return new Response(
        JSON.stringify({
          statusCode: 403,
          code: ROLE_PREVIEW_REFUSAL_CODE,
          message: "Viewing as a role; writes are off until the preview ends.",
        }),
        { status: 403, headers: { "content-type": "application/json" } },
      );
    },
  };
}
