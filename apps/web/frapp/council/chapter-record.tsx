"use client";

import {
  useCouncilChaptersAccess,
  useCurrentChapter,
  type CouncilChapterRow,
  type useCouncilChapterSteps,
} from "@repo/hooks";
import {
  COUNCIL_CHAPTER_WORDS as WORDS,
  useCouncilChapterPage,
  type CouncilChapterPage,
} from "@repo/hooks/council-chapter-page";
import { emailHref } from "@repo/hooks/council-officers";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_OFFICERS_WORDS,
  moreLabel,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Face } from "@repo/ui/web/face";
import { Group } from "@repo/ui/web/group";
import { MoreMenu } from "@repo/ui/web/menu";
import { useSearchParams } from "@repo/ui/web/page-move";
import { Plate, PlateRow } from "@repo/ui/web/plate";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { useAddress } from "../shell/use-address";
import { useShellAccess } from "../shell/use-shell-access";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ChapterSemester } from "./chapter-semester";
import { useChapterSteps } from "./use-chapter-steps";

/** A chapter of the council's, at `/chapters?chapter=<id>`. */
export function ChapterRecord() {
  const id = useSearchParams().get(WEB_ADDRESS_PARAMS.councilChapters.chapter);
  // Another chapter starts the page afresh: no question carries over.
  return id ? <ChapterPage key={id} chapterId={id} /> : null;
}

/**
 * One chapter, opened (#9148): what is true of it on its own color, its
 * officers with their emails, and how it has done at the council's events,
 * each of which opens. One still waiting on an answer has the answer in the
 * header. The phone's: `apps/mobile/frapp/council/chapter-screen.tsx`.
 */
function ChapterPage({ chapterId }: { chapterId: string }) {
  const { finish } = useAddress();
  const { access } = useShellAccess();
  const who = useCouncilChaptersAccess(access, useCurrentChapter().data?.id);
  const { steps, questions } = useChapterSteps({
    held: who.held,
    onEnded: () => finish(),
  });
  const page = useCouncilChapterPage(chapterId, who);
  const { row } = page;

  let missing;
  if (who.isCouncil && !who.view.read) {
    missing = <EmptyLine line={COPY.noAccess} />;
  } else if (page.failed) {
    missing = <ErrorCard {...page.failed} />;
  } else if (page.gone) {
    missing = <EmptyLine line={WORDS.gone} />;
  }

  let body;
  if (missing) {
    body = missing;
  } else if (!row || page.coming) {
    body = (
      <Skeleton label={WORDS.loading}>
        <div className="fr:flex fr:flex-col fr:gap-6">
          <SkeletonTicket next />
          <div className="fr:flex fr:flex-col fr:gap-2">
            <SkeletonHeading />
            <Group>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </Group>
          </div>
        </div>
      </Skeleton>
    );
  } else {
    const { chapter, link } = row;
    const { recruitment, semester } = page.failures;
    body = (
      <>
        <Plate
          color={chapter.color}
          name={chapter.name}
          over={page.standing}
          lead={
            <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
          }
          end={
            link.status === "proposed" ? undefined : (
              <MoreMenu
                label={moreLabel(chapter.name)}
                entries={steps.menu(row, who.canManage)}
              />
            )
          }
        >
          {page.facts.map((fact) => (
            <PlateRow key={fact.label} {...fact} />
          ))}
        </Plate>
        {recruitment ? <ErrorCard {...recruitment} /> : null}
        <Officers page={page} />
        {page.semester ? <ChapterSemester detail={page.semester} /> : null}
        {semester ? <ErrorCard {...semester} /> : null}
      </>
    );
  }

  return (
    <Pane aria-label={row?.chapter.name ?? WORDS.title}>
      <PaneHeader
        // Its card says the name large, so both answers have the room.
        titleHidden={!missing}
        title={row?.chapter.name ?? WORDS.title}
        action={
          row && !page.coming ? (
            <Answer page={page} row={row} steps={steps} />
          ) : undefined
        }
      />
      <PaneBody className="fr:gap-6">{body}</PaneBody>
      {questions}
    </Pane>
  );
}

/** What to do about it: write to its officers, or answer what waits. */
function Answer({
  page,
  row,
  steps,
}: {
  page: CouncilChapterPage;
  row: CouncilChapterRow;
  steps: ReturnType<typeof useCouncilChapterSteps>;
}) {
  const { name } = row.chapter;
  const busy = steps.busy(row);
  if (row.link.status !== "proposed") {
    return page.emailAll ? (
      <ButtonLink
        label={WORDS.email}
        symbol="email"
        track="Email a chapter's officers"
        href={page.emailAll}
      />
    ) : null;
  }
  if (row.link.proposed_by_side === "council") {
    return (
      <Button
        label={COPY.cancelInvite}
        says={`${COPY.cancelInvite}: ${name}`}
        track={COPY.cancelInvite}
        pending={busy}
        onClick={() => steps.ask(row, "cancel")}
      />
    );
  }
  return (
    <>
      <Button
        label={COPY.decline}
        says={`${COPY.decline}: ${name}`}
        track={COPY.decline}
        disabled={busy}
        onClick={() => steps.ask(row, "decline")}
      />
      <Button
        label={COPY.accept}
        says={`${COPY.accept}: ${name}`}
        track={COPY.accept}
        variant="main"
        pending={busy}
        onClick={() => steps.accept(row)}
      />
    </>
  );
}

function Officers({ page }: { page: CouncilChapterPage }) {
  const paint = useMemberAvatarPaint();
  const { officers, failures } = page;
  if (failures.officers) return <ErrorCard {...failures.officers} />;
  if (!officers) return null;
  const { people, gaps } = officers;
  return (
    <>
      {people.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={COUNCIL_OFFICERS_WORDS.officers}
            count={people.length}
          />
          <Group>
            {people.map((person) => (
              <Row
                key={person.userId}
                size="compact"
                lead={
                  <Face
                    size="small"
                    name={person.name}
                    tint={paint(person.userId, null)}
                  />
                }
                title={person.name}
                meta={person.jobs}
                detail={person.shared ? undefined : person.email}
                label={person.shared ? WORDS.emailOne(person.name) : undefined}
                track="Email an officer"
                href={person.shared ? emailHref([person.email]) : undefined}
                trailing={person.shared ? <Symbol name="email" /> : undefined}
              />
            ))}
          </Group>
        </section>
      ) : null}
      {gaps.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={COUNCIL_OFFICERS_WORDS.noOne} />
          <Group>
            {gaps.map(({ line, jobs }) => (
              <Row key={line} emphasis="read" title={line} meta={jobs} wrap />
            ))}
          </Group>
        </section>
      ) : null}
    </>
  );
}
