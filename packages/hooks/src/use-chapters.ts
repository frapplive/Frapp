"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { markLegalAcceptanceRecorded } from "./legal-acceptance";
import { putSignedUpload } from "./put-signed-upload";
import { broughtBy, forgetBroughtBy } from "./brought-by";
import { isAlreadyOnFrapp } from "./founding";
import { CHAPTER_DIRECTORY_KEY } from "./use-chapter-directory";
import { WAITING_COUNCIL_INVITES_KEY } from "./waiting-council-invites-key";
import {
  readSignedUpload,
  type CouncilType,
  type SubscriptionStatus,
  type TenantKind,
} from "@repo/validation";

export interface ChapterMembershipSummary {
  chapter_id: string;
  member_id: string;
  role_ids: string[];
  has_completed_onboarding: boolean;
  /**
   * `MODULE_CATALOG` keys whose ops-setup nudge this member has dismissed in
   * this chapter (#492), plus `setup-checklist` once they hide the setup
   * checklist (`MEMBER_DISMISSAL_KEYS`). Optional here for the same reason the rest of this
   * interface warns about: `useListChapters` *asserts* the response into this
   * type, so a server older than the column returns `undefined` at runtime with
   * nothing failing to say so.
   */
  dismissed_ops_nudges?: string[];
  /**
   * The member-safe projection the API actually returns, not the `chapters`
   * row (#930). `stripe_customer_id` and `subscription_id` were declared here
   * and are deliberately gone: this endpoint carries no billing permission, so
   * the server withholds them. They are available from `GET /v1/billing/status`
   * to callers holding `billing:view`.
   *
   * Keep this in step with `CHAPTER_MEMBER_VIEW_FIELDS` on the API side.
   * `useListChapters` asserts the response into this type, so a field declared
   * here that the server does not send is `undefined` at runtime with nothing
   * failing to say so.
   */
  chapter: {
    id: string;
    name: string;
    university: string;
    subscription_status: SubscriptionStatus;
    past_due_since: string | null;
    accent_color: string | null;
    logo_path: string | null;
    donation_url: string | null;
    created_at: string;
    updated_at: string;
    org_archetype?: string;
    enabled_modules?: Record<string, boolean>;
    vocabulary?: Record<string, unknown>;
    branding?: Record<string, unknown>;
    theme_palette?: Record<string, unknown>;
    analytics_opt_out?: boolean;
    /** The tenant kind; `council` draws the council shell (#5933). */
    kind?: TenantKind;
    /** A council's type; null on a chapter (#5933). */
    council_type?: CouncilType | null;
  };
  /** The tenant's kind, as the row's top level carries it too (#5918). */
  kind?: TenantKind;
  /** The tenant's current URL slug. */
  slug?: string | null;
}

function chapterQueryKey(...parts: Array<string | null | undefined>) {
  return ["chapters", ...parts];
}

/**
 * The cache key `useCurrentChapter` reads. Exported for writers that change a
 * field the member view carries: `usePatchOrgConfig` patches `enabled_modules`
 * here too, because the web shell's module gate reads it from this payload.
 */
export function currentChapterQueryKey(chapterId: string | null | undefined) {
  return chapterQueryKey("current", chapterId);
}

/** The key {@link useListChapters} reads: the member's own, whatever chapter is open. */
export function accessibleChaptersKey() {
  return chapterQueryKey("accessible");
}

/** The read useListChapters / useAccessibleChapters makes, for prefetching (#7605). */
export function accessibleChaptersQuery(client: FrappClient) {
  return queryOptions({
    queryKey: accessibleChaptersKey(),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chapters", { signal });
      if (error) throw error;
      return (data ?? []) as ChapterMembershipSummary[];
    },
    staleTime: 60_000,
  });
}

/**
 * After joining or founding a chapter: every read about chapters is out of
 * date. The list of theirs stays while it is read again, or the screens before
 * the app would cover the step they are on. It may say that they have none,
 * which the app's gate doesn't take from a list being read
 * (`membershipsRead`), so it is read again here even with nothing showing it.
 */
export function rereadMyChapters(
  queryClient: QueryClient,
  client: FrappClient,
) {
  void queryClient.invalidateQueries({ queryKey: chapterQueryKey() });
  void queryClient.prefetchQuery(accessibleChaptersQuery(client));
}

export function useListChapters(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    ...accessibleChaptersQuery(client),
    enabled: options?.enabled ?? true,
  });
}

/**
 * @alias Both names have app callers; collapsing them into one is its own
 * change across apps/web and apps/mobile (#4544), so knip lets the pair be.
 */
export const useAccessibleChapters = useListChapters;

/** The read useCurrentChapter makes, for prefetching (#7605). */
export function currentChapterQuery(
  client: FrappClient,
  chapterId: string | null | undefined,
) {
  return queryOptions({
    queryKey: chapterQueryKey("current", chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chapters/current", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
  });
}

export function useCurrentChapter(options?: {
  chapterId?: string | null;
  enabled?: boolean;
}) {
  const client = useFrappClient();
  const activeChapterId = useActiveChapterId();
  const chapterId = options?.chapterId ?? activeChapterId ?? null;
  const baseEnabled = options?.enabled ?? true;
  const enabled = baseEnabled && !!chapterId;

  return useQuery({
    ...currentChapterQuery(client, chapterId),
    enabled,
  });
}

export interface OnboardChapterInput {
  name: string;
  university: string;
  org_archetype?: string;
  directory_id?: string;
  branding?: {
    greek_letters?: string;
    short_name?: string;
    show_greek_letters?: boolean;
    designation?: string;
    school_short?: string;
    founded_at?: number;
    colors?: { accent?: string };
  };
  /** FRA-17: admin accepted the Terms of Service + Privacy Policy. Must be true. */
  accept_terms_privacy: boolean;
}

/**
 * Onboarding wizard submit (Chunk 03). Creates the chapter, materializes its
 * config from the archetype seed, seeds default channels, and posts the welcome
 * message — all server-side (cold path), never via the chat Edge Functions.
 */
export function useOnboardChapter() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["chapters", "onboard-chapter"],
    mutationFn: async (body: OnboardChapterInput) => {
      const brought_by = broughtBy();
      const { data, error } = await client.POST("/v1/chapters/onboard", {
        body: brought_by ? { ...body, brought_by } : body,
      });
      if (error) throw error;
      return data as unknown as { id: string } & Record<string, unknown>;
    },
    onSuccess: () => {
      forgetBroughtBy();
      // The wizard's checkbox is also the officer's own acceptance (#2302).
      markLegalAcceptanceRecorded(queryClient);
      rereadMyChapters(queryClient, client);
    },
    onError: (error) => {
      // Someone founded this row meanwhile (409, #6562): the cached search
      // still says it isn't on Frapp, so a retyped search would lead back
      // into founding it. Read the directory again.
      if (isAlreadyOnFrapp(error)) {
        queryClient.invalidateQueries({ queryKey: CHAPTER_DIRECTORY_KEY });
        // So does a council's invite to set it up (#9071).
        queryClient.invalidateQueries({
          queryKey: WAITING_COUNCIL_INVITES_KEY,
        });
      }
    },
  });
}

/**
 * Persists the caller's active chapter server-side so it lands in the
 * `active_chapter_id` claim of subsequently issued access tokens
 * (spec/behavior/multi-tenancy.md).
 *
 * The claim only changes when a token is issued, so callers MUST refresh the
 * Supabase session afterwards — otherwise the previous claim stands until the
 * current token expires. `apps/web/lib/auth/select-chapter.ts` wraps this hook
 * with that refresh; prefer it over calling this directly.
 */
export function useActivateChapter() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["chapters", "activate-chapter"],
    mutationFn: async (chapterId: string) => {
      const { data, error } = await client.POST("/v1/chapters/{id}/activate", {
        params: { path: { id: chapterId } },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: chapterQueryKey() });
    },
  });
}

/**
 * What every write to the current chapter does on success: refetch the
 * chapter queries, so the shell (the nav tile, the accent) repaints. The
 * `["chapters"]` prefix covers `["chapters", "current", id]` and the
 * memberships list alike. Returns the refetch, for a caller that must not
 * resolve before it lands; the others fire and forget.
 */
function useInvalidateCurrentChapter() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: chapterQueryKey() });
}

/** Mint a signed upload URL for the active chapter's next logo. */
async function mintChapterLogoUpload(
  client: FrappClient,
  filename: string,
  contentType: string,
) {
  const { data, error } = await client.POST("/v1/chapters/current/logo-url", {
    body: { filename, content_type: contentType },
  });
  if (error) throw error;
  return data;
}

/** Make an uploaded object the active chapter's logo. */
async function confirmChapterLogo(client: FrappClient, storagePath: string) {
  const { data, error } = await client.POST("/v1/chapters/current/logo", {
    body: { storage_path: storagePath },
  });
  if (error) throw error;
  return data;
}

export function useUpdateChapter() {
  const client = useFrappClient();
  const invalidate = useInvalidateCurrentChapter();
  return useMutation({
    mutationKey: ["chapters", "update-chapter"],
    mutationFn: async (body: {
      name?: string;
      university?: string;
      accent_color?: string;
      donation_url?: string;
    }) => {
      const { data, error } = await client.PATCH("/v1/chapters/current", {
        body,
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles once the chapter is read again: a
    // field that saves on its own (#6033) shows the saved value at once,
    // never the old one between the save and the re-read.
    onSuccess: () => invalidate(),
  });
}

/** A logo file, already through `inspectUploadFile("image", …)`. */
export interface ChapterLogoUpload {
  body: Blob;
  filename: string;
  /** The type `inspectUploadFile` resolved, not the browser's `file.type`. */
  contentType: string;
}

/**
 * Upload or replace the active chapter's logo (#2591): mint a signed URL, PUT
 * the bytes, then confirm the path, which is the step that changes what the
 * chapter shows and writes the audit row.
 *
 * Every mint is a fresh key (#2592), so a replacement never collides with the
 * logo it replaces and the PUT needs no upsert; confirm deletes the old object.
 * A failure at any step leaves the current logo in place. On success the
 * current-chapter query is invalidated, so the shell repaints with the new
 * signed `logo_url`, a different URL from the old one because the key changed.
 */
export function useUploadChapterLogo() {
  const client = useFrappClient();
  const invalidate = useInvalidateCurrentChapter();
  return useMutation({
    mutationKey: ["chapters", "upload-chapter-logo"],
    mutationFn: async ({ body, filename, contentType }: ChapterLogoUpload) => {
      const signed = await mintChapterLogoUpload(client, filename, contentType);
      const { signedUrl, storagePath } = readSignedUpload(signed);
      await putSignedUpload({
        signedUrl,
        body,
        contentType,
        describeRejection: () =>
          "The logo didn't upload. Use a PNG, JPEG, GIF or WebP image and try again.",
      });
      return confirmChapterLogo(client, storagePath);
    },
    onSuccess: () => {
      void invalidate();
    },
  });
}

/**
 * Step 1 of 3 for a client that PUTs the bytes itself: mobile holds a
 * `file://` URI, not a DOM `Blob`, so it can't use {@link useUploadChapterLogo}
 * (the same split as `useRequestAvatarUploadUrl`). The route declares only
 * these two fields and the API forbids any other, so a caller must not pass
 * `size_bytes` through.
 */
export function useRequestChapterLogoUploadUrl() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["chapters", "request-chapter-logo-upload-url"],
    mutationFn: (body: { filename: string; content_type: string }) =>
      mintChapterLogoUpload(client, body.filename, body.content_type),
  });
}

/**
 * Step 3 of 3: make the uploaded object the chapter's logo. Resolves once the
 * current chapter has refetched, so a caller that clears its busy state on
 * resolve already has the new signed `logo_url`.
 */
export function useConfirmChapterLogo() {
  const client = useFrappClient();
  const invalidate = useInvalidateCurrentChapter();
  return useMutation({
    mutationKey: ["chapters", "confirm-chapter-logo"],
    mutationFn: (storagePath: string) =>
      confirmChapterLogo(client, storagePath),
    // Returned, so the mutation resolves only once the refetch lands.
    onSuccess: () => invalidate(),
  });
}

/** Remove the active chapter's logo; the mark falls back to its text. */
export function useRemoveChapterLogo() {
  const client = useFrappClient();
  const invalidate = useInvalidateCurrentChapter();
  return useMutation({
    mutationKey: ["chapters", "remove-chapter-logo"],
    mutationFn: async () => {
      const { data, error } = await client.DELETE("/v1/chapters/current/logo");
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void invalidate();
    },
  });
}
