import {
  isUnderRoute,
  membershipsRead,
  resolveAppGate,
  useCurrentChapter,
  useCurrentUser,
  useLegalAcceptance,
  useListChapters,
  useMyPermissions,
  useOpensOnlyChapter,
} from "@repo/hooks";
import { isTenantKind, owesRealName } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useRolePreview } from "@/lib/role-preview-store";
import { useSelectChapter } from "@/lib/select-chapter";
import { CHAPTER_ONLY_PATHS, COUNCIL_ONLY_PATHS } from "../shell/places";

/**
 * Whether a page belongs to the other kind of space. A council's has no
 * Calendar, Resources or Recruitment: each reads a chapter route that refuses
 * a council. A chapter's has no council Chapters.
 */
export function isOutsideSpace(pathname: string, space: unknown): boolean {
  return (
    (space === "council" &&
      CHAPTER_ONLY_PATHS.some((route) => isUnderRoute(pathname, route))) ||
    (space === "chapter" &&
      COUNCIL_ONLY_PATHS.some((route) => isUnderRoute(pathname, route)))
  );
}

/**
 * What the app's gate says of this account on a page, with the reads it went
 * by: `resolveAppGate` over the phone's own session. The gate draws by it
 * (`app-gate.tsx`), and signing in asks it before the app is opened
 * (`start/app-ahead.tsx`).
 */
export function useAppVerdict(pathname: string) {
  const { chapterId, isChapterResolving } = useAuthSession();
  const chapters = useListChapters();
  const legal = useLegalAcceptance();
  const permissions = useMyPermissions();
  const current = useCurrentChapter();
  const me = useCurrentUser();
  // An officer viewing as a role that holds nothing is looking, not locked
  // out (web's gate passes the same).
  const previewingRole = useRolePreview() !== null;

  const kind = current.data
    ? isTenantKind((current.data as { kind?: unknown }).kind)
      ? (current.data as { kind: "chapter" | "council" }).kind
      : "chapter"
    : undefined;

  const memberships = membershipsRead(chapters);
  const openingOnlyChapter = useOpensOnlyChapter({
    memberships: memberships.data,
    chosen: !!chapterId || isChapterResolving,
    select: useSelectChapter(),
  });
  const verdict = resolveAppGate({
    memberships,
    activeChapterId: chapterId,
    chapterSettling: isChapterResolving || openingOnlyChapter,
    legal: { data: legal.data, failed: legal.isError },
    permissions: {
      data: Array.isArray(permissions.data?.permissions)
        ? (permissions.data.permissions as string[])
        : undefined,
      failed: permissions.isError,
    },
    outsideSpace: isOutsideSpace(pathname, kind),
    previewingRole,
    realNameOwed: {
      data: me.data === undefined ? undefined : owesRealName(me.data),
      failed: me.isError,
    },
  });
  return {
    verdict,
    chapters,
    legal,
    permissions,
    me,
    chapterId,
    memberships: memberships.data,
    previewingRole,
    kind,
  };
}
