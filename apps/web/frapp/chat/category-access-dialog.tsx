"use client";

import type { ReactNode } from "react";
import {
  CATEGORY_ACCESS_WORDS as WORDS,
  categoryFollowersLine,
  useCategoryAccessEdit,
} from "@repo/hooks/category-access";
import type { ChapterCategoryRow } from "@repo/hooks";
import type { ChannelAccessQuestion } from "@repo/hooks/channel-access";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Group } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { toast } from "../ui/toast";
import { RolePills } from "./role-pills";

const FACT_ROW_CLASS =
  "fr:flex fr:min-h-row-compact fr:items-start fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2.5 fr:first:border-t-0";

/**
 * A category's who can see and who can post (#7899 row 11), from its
 * heading's menu in the rail, for whoever may manage channels. Today's Chat
 * admin edits it under the category's row (`chat-admin-page.tsx`); here it
 * is Details' pills (`RolePills`) in a dialog: each change saves at once with
 * Undo, as Details does, and the channels that follow the category (and so
 * move with it) are named under them as a fact.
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
      open={category !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={category ? WORDS.titleFor(category.name) : WORDS.title}
      actions={
        <Button variant="main" onClick={onClose}>
          {WORDS.done}
        </Button>
      }
    >
      {category ? (
        <CategoryAccess key={category.id} category={category} />
      ) : null}
    </Dialog>
  );
}

function CategoryAccess({ category }: { category: ChapterCategoryRow }) {
  const edit = useCategoryAccessEdit(category, toast);
  if (edit.failed) {
    return <ErrorCard title={WORDS.loadFailed} onRetry={edit.retry} />;
  }
  if (!edit.known) {
    return (
      <Skeleton label={WORDS.title}>
        <SkeletonLine width="long" />
        <SkeletonLine width="medium" />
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
        onChange={(next) => void edit.change(question, next)}
      />
    );
  };
  return (
    <Group role="group" aria-label={WORDS.title}>
      <dl className="fr:m-0">
        <AccessFact label={WORDS.whoCanSee}>{pills("see")}</AccessFact>
        <AccessFact label={WORDS.whoCanPost}>{pills("post")}</AccessFact>
        <AccessFact label={WORDS.following}>
          <span className="fr:text-label">
            {categoryFollowersLine(edit.following)}
          </span>
        </AccessFact>
      </dl>
    </Group>
  );
}

/**
 * One row of who can see, who can post and the like: its name in a third of
 * the row, its answer beside it, as Details' facts. New channel's lists use
 * it too.
 */
export function AccessFact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={FACT_ROW_CLASS}>
      <dt className="fr:w-1/3 fr:shrink-0 fr:pt-1 fr:text-meta fr:text-text-muted">
        {label}
      </dt>
      <dd className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:break-words">
        {children}
      </dd>
    </div>
  );
}
