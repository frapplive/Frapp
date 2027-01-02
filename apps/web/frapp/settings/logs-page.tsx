"use client";

import { useRef } from "react";
import {
  CHAPTER_LOGS_WORDS as WORDS,
  useChapterLogsSettings,
} from "@repo/hooks/chapter-logs-settings";
import type { ChapterLogRow } from "@repo/hooks/chapter-logs";
import { oldSettingsWebPath } from "@repo/hooks/settings-old-links";
import {
  settingsPagesFor,
  type SettingsPagesContext,
} from "@repo/hooks/settings-pages";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { MemberPopout, useMemberPopout } from "../chat/member-popout";
import { FilterButton } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { settingMark } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Logs (3F10, #7452; R15Settings): the chapter's record
 * of officer changes, newest first, grouped by day, one change a row: who
 * did what to what, the fields it changed under it, the time at its end.
 * A line opens what it is about: a member's card over the list, or the
 * page of this window that holds it. Filtered the one way a list filters: the Filter button
 * with Kind, Person and When, and the filters that are on as chips under
 * it. GitHub's and Linear's audit logs read this way.
 *
 * Read-only, so offline it keeps what it read and a failed read offers its
 * retry. The model is `@repo/hooks/chapter-logs-settings`, which the
 * phone's screen (`apps/mobile/frapp/settings/logs-screen.tsx`) draws too.
 * Not a feature page: the window's title over it, as Semester.
 */
export function LogsPage({ context }: { context: SettingsPagesContext }) {
  const card = useMemberPopout();
  const pages = settingsPagesFor(context);
  const logs = useChapterLogsSettings();
  if (!logs.access.reads) return <EmptyLine line={WORDS.cantOpen} />;

  /** What a line opens, for a viewer who has it. */
  const opened = ({ about }: ChapterLogRow) => {
    if (about?.to === "member") {
      const { userId } = about;
      return {
        onOpen: (anchor: HTMLElement) =>
          card.open({ userId, anchor, side: "bottom" }),
      };
    }
    return about && pages.some(({ id }) => id === about.home.page)
      ? { href: oldSettingsWebPath(about) }
      : {};
  };

  let body;
  if (logs.status === "loading") {
    body = (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  } else if (logs.status === "error") {
    body = (
      <ErrorCard
        title={WORDS.loadError}
        error={logs.error ?? undefined}
        onRetry={logs.retry}
        retrying={logs.retrying}
      />
    );
  } else if (logs.status === "empty") {
    body = <EmptyLine line={logs.emptyLine} />;
  } else {
    body = (
      <div className="fr:flex fr:flex-col fr:gap-6">
        {logs.groups.map((group) => (
          <section key={group.day} className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader title={group.day} />
            <Group>
              {group.rows.map((row) => (
                <LogRow key={row.id} row={row} opens={opened(row)} />
              ))}
            </Group>
          </section>
        ))}
        {logs.hasMore ? (
          <div>
            <Button
              label={WORDS.more}
              size="small"
              pending={logs.loadingMore}
              onClick={logs.more}
            />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div {...settingMark("logs")} className="fr:flex fr:flex-col fr:gap-4">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <div className="fr:flex fr:justify-end">
          <FilterButton count={logs.filtersOn}>
            <FilterRowsBody filters={logs.filterRows} />
          </FilterButton>
        </div>
        <ActiveFilterChips filters={logs.filterRows} />
      </div>
      {body}
      <MemberPopout target={card.target} onClose={card.close} />
    </div>
  );
}

/** One change: who did what to what; the fields it changed; the time. */
function LogRow({
  row,
  opens,
}: {
  row: ChapterLogRow;
  opens: { href?: string; onOpen?: (line: HTMLElement) => void };
}) {
  const end = useRef<HTMLTimeElement>(null);
  const line = [row.actor, row.phrase, row.subject].filter(Boolean).join(" ");
  const { href, onOpen } = opens;
  return (
    <Row
      size="compact"
      title={line}
      wrap
      meta={row.changes.length > 0 ? row.changes.join(" · ") : undefined}
      href={href}
      onOpen={
        onOpen &&
        (() => onOpen(end.current!.closest<HTMLElement>('[role="listitem"]')!))
      }
      trailing={
        <time
          ref={end}
          dateTime={row.createdAt}
          className="fr:text-meta fr:text-text-muted fr:tabular-nums"
        >
          {row.time}
        </time>
      }
    />
  );
}
