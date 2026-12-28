"use client";

import {
  CATEGORY_ACCESS_WORDS as WORDS,
  useCategoryAccessEdit,
} from "@repo/hooks/category-access";
import type { ChapterCategoryRow } from "@repo/hooks";
import type { ChannelAccessQuestion } from "@repo/hooks/channel-access";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Group } from "@repo/ui/web/group";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonControl, SkeletonLine } from "@repo/ui/web/skeleton";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { RolePills } from "./role-pills";
import { ChannelFact } from "@repo/ui/web/channel-fact";

const TELL_SAVED = tellNoticeAs("category-access-dialog: list");

/**
 * A category's who can see and who can post (#7899 row 11), from its
 * heading's menu in the rail, for whoever may manage channels. Today's Chat
 * admin edits it under the category's row (`chat-admin-page.tsx`); here it
 * is Details' pills (`RolePills`) in a dialog: each change saves at once with
 * Undo, as Details does, and the channels that follow the category (and so
 * move with it) are named under them as a fact, with a count for the ones
 * the officer can't read (#7906).
 *
 * The phone's `CategoryAccessSheet` (`apps/mobile/frapp/chat/
 * category-access-sheet.tsx`) is the same, in a sheet. `category` is `null`
 * while it's closed.
 */
export function CategoryAccessDialog({
  category,
  onClose,
}: {
  category: ChapterCategoryRow | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      track="category-access-dialog: title for"
      open={category !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={category ? WORDS.titleFor(category.name) : WORDS.title}
      actions={<Button label={WORDS.done} variant="main" onClick={onClose} />}
    >
      {category ? (
        <CategoryAccess key={category.id} category={category} />
      ) : null}
    </Dialog>
  );
}

function CategoryAccess({ category }: { category: ChapterCategoryRow }) {
  const edit = useCategoryAccessEdit(category, TELL_SAVED);
  if (edit.failed) {
    return <ErrorCard title={WORDS.loadFailed} onRetry={edit.retry} />;
  }
  if (!edit.known) {
    return (
      <Skeleton label={WORDS.title}>
        <Group>
          <dl className="fr:m-0" aria-hidden="true">
            {[WORDS.whoCanSee, WORDS.whoCanPost, WORDS.following].map(
              (label) => (
                <ChannelFact key={label} label={label}>
                  <SkeletonControl size="chip" width="pill" />
                </ChannelFact>
              ),
            )}
          </dl>
        </Group>
      </Skeleton>
    );
  }
  const pills = (question: ChannelAccessQuestion) => {
    const list = question === "see" ? edit.see : edit.post;
    return (
      <RolePills
        question={question}
        everyone={list === null}
        pills={question === "see" ? edit.seePills : edit.postPills}
        options={edit.options}
        disabled={edit.busy}
        allowPeople={false}
        onChange={(next) => void edit.change(question, next)}
      />
    );
  };
  return (
    <>
      <Group role="group" aria-label={WORDS.title}>
        <dl className="fr:m-0">
          <ChannelFact label={WORDS.whoCanSee}>{pills("see")}</ChannelFact>
          <ChannelFact label={WORDS.whoCanPost}>{pills("post")}</ChannelFact>
          {edit.followingFailed ? null : (
            <ChannelFact label={WORDS.following}>
              {edit.following === null ? (
                <Skeleton label={WORDS.following}>
                  <SkeletonLine width="medium" />
                </Skeleton>
              ) : (
                <span className="fr:text-label">{edit.following}</span>
              )}
            </ChannelFact>
          )}
        </dl>
      </Group>
      {edit.followingFailed ? (
        <div className="fr:mt-3">
          <ErrorCard
            title={WORDS.followingFailed}
            error={edit.followingError}
            onRetry={edit.retryFollowing}
            retrying={edit.retryingFollowing}
          />
        </div>
      ) : null}
    </>
  );
}
