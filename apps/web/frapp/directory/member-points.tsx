"use client";

import { DIRECTORY_WORDS, useMemberDisplayNames } from "@repo/hooks";
import {
  memberHistoryAsked,
  useMemberPointsHistory,
} from "@repo/hooks/member-page";
import { PROFILE_RECORDS_WORDS as WORDS } from "@repo/hooks/profile-records";
import { usePointWords } from "@repo/hooks/use-point-words";
import { WEB_ADDRESS_PARAMS, pointsTitle } from "@repo/validation";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useSearchParams } from "@repo/ui/web/page-move";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { PointLines } from "../profile/point-lines";
import { useLeaveUnopened } from "../shell/opening-form";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { useChapterDirectory } from "./use-chapter-directory";

/**
 * Another member's points (R15Profile; 3D7, #7439), opened from Points on
 * their card: for an officer who reads the ledger, every line behind their
 * number this semester, as your own Points draws yours. Adjust points is
 * behind the card's "..." (#7898 row 6).
 */
export function MemberPoints() {
  const userId = useSearchParams().get(WEB_ADDRESS_PARAMS.members.member) ?? "";
  const words = usePointWords();
  const dir = useChapterDirectory();
  const { nameFor } = useMemberDisplayNames();
  const row = dir.rowFor(userId);
  const has = row !== null && memberHistoryAsked(row.member, dir);
  const { refused, read, lines } = useMemberPointsHistory(userId, has);
  // An old link: to someone who left, which is said, or to points that aren't
  // theirs to read or that the member's role doesn't earn.
  const known = dir.status === "ready" && !dir.coming;
  useLeaveUnopened(
    known && !row ? DIRECTORY_WORDS.memberGone : refused || (known && !has),
  );
  const failed = dir.status === "error";
  const name = row?.name ?? nameFor(userId) ?? "";
  return (
    <Pane aria-label={name || undefined}>
      <PaneHeader title={name || pointsTitle(words)} compact />
      <PaneBody>
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={WORDS.history}
            count={lines.length > 0 ? lines.length : undefined}
          />
          {failed || (read.isError && read.data === undefined) ? (
            <ErrorCard
              title={WORDS.theirPointsFailed(words)}
              error={failed ? dir.error : read.error}
              onRetry={failed ? dir.retry : () => void read.refetch()}
              retrying={read.isFetching}
            />
          ) : read.data === undefined ? (
            <Skeleton label={WORDS.theirPointsLoading(words)}>
              <SkeletonRow lead="thing" />
              <SkeletonRow lead="thing" />
            </Skeleton>
          ) : lines.length === 0 ? (
            <EmptyPlace place="pointsHistory" />
          ) : (
            <PointLines lines={lines} />
          )}
        </section>
      </PaneBody>
    </Pane>
  );
}
