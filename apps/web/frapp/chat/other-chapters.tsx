"use client";

import { useEffect, useRef, useState } from "react";
import { NEW_MESSAGE_TITLE } from "@repo/hooks";
import { useOutsideFace } from "@repo/hooks/conversation-face";
import {
  useMessageAll,
  useWriteToOutside,
  type OutsidePerson,
} from "@repo/hooks/other-chapters";
import {
  useOtherChapterPage,
  useOtherChaptersList,
  type OtherChaptersRow as RowModel,
  type OutsidePersonRow,
} from "@repo/hooks/other-chapters-view";
import { BETWEEN_WORDS as WORDS, OTHER_CHAPTERS_ALL } from "@repo/validation";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmojiText } from "@repo/ui/web/emoji";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { MarkRow } from "@repo/ui/web/mark-row";
import { Plate } from "@repo/ui/web/plate";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { Pane, PaneBody } from "../ui/pane";
import { paneEscape } from "../ui/pane-escape";
import { usePaneFrame } from "../ui/pane-frame";
import { PaneBack, PaneHeader } from "../ui/pane-header";

/** How many chapters' marks stand before the row's name. */
const MARKS_SHOWN = 3;

const tell = tellAs("other-chapters: already asked");

const SECTION_CLASS = "fr:flex fr:flex-col fr:gap-2";

/** New message's way to the other chapters, over the people it lists. */
export function OtherChaptersRow({
  row: { title, line, chapters, coming },
  onOpen,
}: {
  row: RowModel;
  onOpen: () => void;
}) {
  return (
    <div className="fr:px-2.5 fr:pt-3">
      {coming ? (
        <Skeleton label={WORDS.chaptersLoading}>
          <Group>
            <SkeletonRow lead="thing" />
          </Group>
        </Skeleton>
      ) : (
        <Group>
          <Row
            lead={
              chapters.length > 0 ? (
                <MarkRow
                  chapters={chapters.slice(0, MARKS_SHOWN)}
                  shown={MARKS_SHOWN}
                />
              ) : undefined
            }
            title={title}
            meta={line ?? undefined}
            track="Other chapters"
            onOpen={onOpen}
          />
        </Group>
      )}
    </div>
  );
}

/**
 * The other chapters, in New message's place while someone is looked for
 * there: the list of them, or one chapter's page over it. Someone picked on
 * either goes in To, with the words already written kept, and New message is
 * back. A request already waiting between them opens instead.
 */
export function OtherChaptersPane({
  at,
  onChapter,
  onList,
  onPicked,
  onOpenRequest,
  onBack,
}: {
  /** The chapter open, or `OTHER_CHAPTERS_ALL` for the list. */
  at: string;
  onChapter: (chapterId: string) => void;
  /** Back from a chapter to the list. */
  onList: () => void;
  /** Someone is in To. */
  onPicked: () => void;
  /** Opens a request already waiting between them, in New message's place. */
  onOpenRequest: (requestId: string) => void;
  /** Back from the list to New message. */
  onBack: () => void;
}) {
  // Kept here, over both: back from a chapter the search still stands.
  const [query, setQuery] = useState("");
  const list = useOtherChaptersList(query);
  const viewerId = useChatViewerId();
  const messageAll = useMessageAll(viewerId, onPicked);
  const pick = useWriteToOutside(viewerId, {
    openRequest: onOpenRequest,
    openNewMessage: onPicked,
    tell,
  });
  return at === OTHER_CHAPTERS_ALL ? (
    <ChapterList
      list={list}
      query={query}
      onQuery={setQuery}
      onChapter={onChapter}
      onPick={pick}
      onBack={onBack}
    />
  ) : (
    <ChapterPage
      key={at}
      chapterId={at}
      back={{ to: list.title, onBack: onList }}
      onPick={pick}
      onAll={messageAll}
    />
  );
}

/**
 * What was pressed to open a pane goes as it opens, so the keyboard goes to
 * the pane, unless something in it has taken it already.
 */
function useOpensFocused() {
  const pane = useRef<HTMLElement>(null);
  useEffect(() => {
    const it = pane.current;
    if (it && !it.contains(document.activeElement)) {
      it.focus({ preventScroll: true });
    }
  }, []);
  return pane;
}

/**
 * The header of a level over New message. Its arrow goes one level up, and
 * takes the place of the one its pane would have over another page.
 */
function LevelHeader({
  title,
  back,
}: {
  title: string;
  back: { to: string; onBack: () => void };
}) {
  const framed = Boolean(usePaneFrame()?.back);
  return (
    <PaneHeader
      compact
      title={title}
      back={framed ? back : undefined}
      lead={framed ? undefined : <PaneBack {...back} />}
    />
  );
}

function ChapterList({
  list,
  query,
  onQuery,
  onChapter,
  onPick,
  onBack,
}: {
  list: ReturnType<typeof useOtherChaptersList>;
  query: string;
  onQuery: (query: string) => void;
  onChapter: (chapterId: string) => void;
  onPick: (person: OutsidePerson) => void;
  onBack: () => void;
}) {
  const pane = useOpensFocused();
  const { title, failed, chapters, people, peopleComing, peopleFailed } = list;
  let body;
  if (list.loading) {
    body = (
      <Skeleton
        label={WORDS.chaptersLoading}
        className="fr:flex fr:flex-col fr:gap-4"
      >
        <SkeletonControl size="base" />
        <Group>
          <SkeletonRow lead="thing" meta={false} />
          <SkeletonRow lead="thing" meta={false} width="long" />
          <SkeletonRow lead="thing" meta={false} />
        </Group>
      </Skeleton>
    );
  } else if (failed) {
    body = <OutsideFailed {...failed} />;
  } else {
    body = (
      <>
        {list.searchable ? (
          <div className="fr:shrink-0">
            <SearchField
              size="base"
              autoFocus
              value={query}
              onChange={onQuery}
              placeholder={WORDS.search}
              label={WORDS.search}
            />
          </div>
        ) : null}
        {list.empty ? <EmptyLine line={list.empty} /> : null}
        {chapters.length > 0 ? (
          <Group>
            {chapters.map((chapter) => (
              <Row
                key={chapter.id}
                lead={<ChapterMark {...markOf(chapter)} size="wide" />}
                title={chapter.name}
                track="other-chapters: chapter"
                onOpen={() => onChapter(chapter.id)}
              />
            ))}
          </Group>
        ) : null}
        {peopleFailed ? (
          <OutsideFailed {...peopleFailed} />
        ) : people.length > 0 || peopleComing ? (
          <section className={SECTION_CLASS}>
            <SectionHeader title={WORDS.people} />
            {people.length > 0 ? (
              <People people={people} lettered onPick={onPick} />
            ) : (
              <Skeleton label={WORDS.people}>
                <Group>
                  <SkeletonRow />
                </Group>
              </Skeleton>
            )}
          </section>
        ) : null}
      </>
    );
  }
  return (
    <Pane
      ref={pane}
      tabIndex={-1}
      aria-label={title}
      className="fr:outline-none"
      onKeyDown={paneEscape(onBack)}
    >
      <LevelHeader title={title} back={{ to: NEW_MESSAGE_TITLE, onBack }} />
      <PaneBody keep="other-chapters" className="fr:gap-4">
        {body}
      </PaneBody>
    </Pane>
  );
}

function ChapterPage({
  chapterId,
  back,
  onPick,
  onAll,
}: {
  chapterId: string;
  back: { to: string; onBack: () => void };
  onPick: (person: OutsidePerson) => void;
  /** Starts a message to everyone in a section. */
  onAll: (people: readonly OutsidePerson[]) => void;
}) {
  const { failed, empty, chapter, school, sections } =
    useOtherChapterPage(chapterId);
  const pane = useOpensFocused();
  return (
    <Pane
      ref={pane}
      tabIndex={-1}
      aria-label={chapter?.name ?? WORDS.chapter}
      className="fr:outline-none"
      onKeyDown={paneEscape(back.onBack)}
    >
      <LevelHeader title={WORDS.chapter} back={back} />
      <PaneBody className="fr:gap-6">
        {chapter ? (
          <Plate
            color={chapter.color}
            over={school ?? undefined}
            name={chapter.name}
            lead={
              <ChapterMark
                {...markOf(chapter)}
                size="bare"
                on={chapter.color}
              />
            }
          />
        ) : null}
        {failed ? (
          <OutsideFailed {...failed} />
        ) : empty ? (
          <EmptyLine line={empty} />
        ) : chapter ? (
          sections.map(({ title, people, all }) => (
            <section key={title} className={SECTION_CLASS}>
              <SectionHeader
                title={title}
                action={
                  all ? (
                    <LinkButton
                      label={WORDS.messageAll}
                      track="Message all"
                      onClick={() => onAll(all)}
                    />
                  ) : undefined
                }
              />
              <People people={people} onPick={onPick} />
            </section>
          ))
        ) : (
          <Skeleton label={WORDS.chapterLoading}>
            <div className="fr:flex fr:flex-col fr:gap-6">
              <SkeletonTicket next />
              <div className={SECTION_CLASS}>
                <SkeletonHeading />
                <Group>
                  <SkeletonRow />
                  <SkeletonRow />
                  <SkeletonRow />
                </Group>
              </div>
            </div>
          </Skeleton>
        )}
      </PaneBody>
    </Pane>
  );
}

/** People to write to, each with what they do. */
function People({
  people,
  lettered = false,
  onPick,
}: {
  people: readonly OutsidePersonRow[];
  /** Their faces wear their chapter's letters: nothing around them says it. */
  lettered?: boolean;
  onPick: (person: OutsidePerson) => void;
}) {
  const faceOf = useOutsideFace();
  return (
    <Group>
      {people.map(({ key, person, line }) => {
        const { src, tint, chapter } = faceOf(person);
        return (
          <Row
            key={key}
            lead={
              <Face
                name={person.name}
                src={src}
                tint={tint}
                chapter={lettered ? chapter : undefined}
                size="medium"
              />
            }
            title={<EmojiText text={person.name} />}
            meta={line || undefined}
            track="other-chapters: person"
            onOpen={() => onPick(person)}
          />
        );
      })}
    </Group>
  );
}

/** What couldn't be read about other chapters, and asking again. */
export function OutsideFailed({
  title,
  error,
  retry,
  retrying,
}: NonNullable<ReturnType<typeof useOtherChaptersList>["failed"]>) {
  return (
    <ErrorCard
      title={title}
      error={error}
      onRetry={retry}
      retrying={retrying}
    />
  );
}
