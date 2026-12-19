"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ACCOUNT_PAGE_WORDS,
  DIRECTORY_MIN_QUERY_LENGTH,
  isApplePrivateRelay,
  SIGN_IN_WORDS,
  useChapterDirectorySearch,
  useDebouncedValue,
  useListChapters,
  useMyPermissions,
  useMySchoolChapters,
  usePendingInvites,
  type ChapterDirectoryResult,
} from "@repo/hooks";
import {
  choiceFromDirectoryRow,
  directoryRowName,
  directoryRowTitle,
  heldFoundingChoice,
  holdFoundingChoice,
  organizationFromSearch,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { timing } from "@repo/theme/tokens";
import {
  FIND_CHAPTER_WORDS,
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import {
  isJoinSkipCandidate,
  shouldSkipJoinForMember,
} from "@/lib/auth/join-visit";
import { useLeaveAccount } from "../../gate/use-leave-account";
import {
  FOUND_PATH,
  HOME_PATH,
  JOIN_PATH,
  START_COUNCIL_PATH,
} from "../../routes";
import { Button } from "../../ui/button";
import { Dialog } from "../../ui/dialog";
import { Face } from "../../ui/face";
import { SearchField } from "../../ui/field";
import type { MenuEntry } from "../../ui/menu";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { S } from "../../ui/symbol";
import { toast } from "../../ui/toast";
import { useJoinSession } from "../join/join-session";
import { OtherLinkForm } from "../join/other-link-form";
import { AddChapter } from "./add-chapter";
import { FindFrame } from "./find-frame";

/** A chapter that is on Frapp, as its card names it. */
type OnFrapp = { name: string; school: string | null };
/** What is open over the page: a chapter's card, or Paste an invite link. */
type Over = { chapter: OnFrapp | null };

/**
 * Where the address keeps what is typed in the search, so coming back from
 * the founder's path (its Back, the browser's) or a reload finds the search
 * as it was left, as the phone's page does by staying under `/found`.
 */
const SEARCH_KEY = "q";

/** A row's leading symbol, and the arrow at a row's end. */
const LEAD_CLASS = "fr:size-icon fr:text-text-muted";
const OPEN_CLASS = "fr:size-icon-small fr:text-text-faint";

/**
 * Find your chapter, on web (#8311): `/join` with no invite in hand, for
 * someone signed in with no chapter. The phone's `find-chapter.tsx`.
 *
 * One search, at the top of the column under the title, with the cursor in
 * it when it is all the page is for. Before anything is typed the page
 * shows what is already waiting: an invite sent to the account's verified
 * email, each with its Join, and the chapters on Frapp at the person's
 * school. Under them, the other ways in: Paste an invite link, and Start a
 * council (#5933).
 *
 * Typing asks the directory. A chapter already on Frapp opens its card,
 * which leads to joining (a chapter is one chapter: nobody starts a second
 * Kappa Tau Gamma by accident). One that isn't has Start, which goes to the
 * founder's path (`/found`) with that chapter. The last row adds what was
 * typed (Add your chapter), which replaced "Not listed".
 *
 * Sign out and Delete account are in the bar's menu: an account with no
 * chapter can't reach Settings.
 *
 * A member here for a second chapter (the switcher's Join another chapter)
 * gets their own chapter's row and the invites, with no search: founding is
 * for an account with no chapter. One who came from sign-in's "Join your
 * chapter" with nothing waiting goes straight to their chapter (#3850,
 * `shouldSkipJoinForMember`).
 *
 * An account signed in with Apple's Hide My Email (#5775) with no chapter
 * and nothing waiting is told why first: the chapter knows the member by
 * another address, and Sign in another way signs out to sign-in.
 *
 * The proxy signs a visitor in before this page (only an invite link opens
 * `/join` signed out).
 */
export function FindChapter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useJoinSession();
  const signedIn = session.state === "signed-in";
  const userId = session.user?.id ?? null;
  const email = session.user?.email ?? null;
  const chapters = useListChapters({ enabled: signedIn });
  const offers = usePendingInvites(signedIn ? userId : null);
  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const current = memberships[0]?.chapter?.name ?? null;
  const known = signedIn && !chapters.isPending && !chapters.isError;
  const school = useMySchoolChapters({ enabled: known && !current });
  // Only the visit that could step aside for a member waits on their role.
  const from = searchParams.get("from");
  const mightSkip = isJoinSkipCandidate({ from });
  const permissions = useMyPermissions({ enabled: signedIn && mightSkip });

  const [query, setQuery] = useState(() => searchParams.get(SEARCH_KEY) ?? "");
  const search = (next: string) => {
    setQuery(next);
    // In place: typing adds no entry to go back through.
    const url = new URL(window.location.href);
    if (next) url.searchParams.set(SEARCH_KEY, next);
    else url.searchParams.delete(SEARCH_KEY);
    window.history.replaceState(null, "", url);
  };
  const [over, setOver] = useState<Over | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  // What the directory is asked: what is typed, once typing has paused. Held
  // here, not in `Results`, which mounts on the keystroke that makes the
  // query long enough to ask: a wait started there would begin at that
  // keystroke's value and ask for it at once.
  const asked = useDebouncedValue(query, timing.searchDebounce);

  const leave = useLeaveAccount({
    onFailed: (line, signOutFailed) =>
      toast({ line: signOutFailed ? TERMS_PROMPT_COPY.signOutFailed : line }),
  });
  const leaving = leave.leaving !== null;

  // The offers' and the school's reads are allowed to fail: the search and
  // Paste an invite link still work.
  const settled =
    known &&
    (!userId || !offers.isPending || offers.isError) &&
    (Boolean(current) || !school.isPending) &&
    !permissions.isLoading;
  const waiting = settled ? (offers.data ?? []) : [];
  const skip =
    settled &&
    shouldSkipJoinForMember({
      from,
      membershipCount: memberships.length,
      offerCount: waiting.length,
      hasAccess:
        (Array.isArray(permissions.data?.permissions)
          ? permissions.data.permissions.length
          : 1) > 0,
    });

  useEffect(() => {
    if (skip) router.replace(HOME_PATH);
  }, [skip, router]);

  useEffect(() => {
    // The proxy only lets a signed-out visit through with an invite.
    if (session.state === "signed-out") {
      window.location.replace(
        `/sign-in?redirectTo=${encodeURIComponent(JOIN_PATH)}`,
      );
    }
  }, [session.state]);

  const found = (choice: FoundingChoice) => {
    holdFoundingChoice(choice);
    router.push(FOUND_PATH);
  };

  const more: MenuEntry[] = [
    {
      label: SHELL_WORDS.signOut,
      detail: email ?? undefined,
      icon: <S.leave />,
      disabled: leaving,
      onSelect: () => {
        // The chapter picked to start was this account's, not the next one's.
        holdFoundingChoice(null);
        void leave.signOut();
      },
    },
    {
      label: ACCOUNT_PAGE_WORDS.deleteAccount,
      icon: <S.delete />,
      danger: true,
      disabled: leaving,
      onSelect: leave.askToDelete,
    },
  ];

  if (adding !== null) {
    return (
      <AddChapter
        initialOrg={adding}
        onBack={() => setAdding(null)}
        onChoose={found}
      />
    );
  }

  if (session.state === "failed" || (signedIn && chapters.isError)) {
    return (
      <FindFrame
        label={FIND_CHAPTER_WORDS.title}
        title={FIND_CHAPTER_WORDS.title}
        // The way out stays: an account stuck here can still sign out.
        more={more}
        layers={leave.confirmDialog}
      >
        {session.state === "failed" ? (
          <ErrorCard onRetry={session.recheck} />
        ) : (
          <ErrorCard
            error={chapters.error}
            retrying={chapters.isFetching}
            onRetry={() => void chapters.refetch()}
          />
        )}
      </FindFrame>
    );
  }

  // A member on their way to their chapter sees the page still loading.
  const ready = settled && !skip;
  const invited = waiting.map((offer) => offer.chapter_id);
  const atSchool =
    ready && !current && !school.isError
      ? (school.data ?? []).filter((chapter) => !invited.includes(chapter.id))
      : [];
  const relay =
    ready && !current && waiting.length === 0 && isApplePrivateRelay(email);

  const searching =
    !current && query.trim().length >= DIRECTORY_MIN_QUERY_LENGTH;
  const title = current
    ? FIND_CHAPTER_WORDS.anotherTitle
    : FIND_CHAPTER_WORDS.title;

  return (
    <FindFrame
      label={title}
      title={title}
      more={more}
      layers={
        <>
          <LinkDialog over={over} onClose={() => setOver(null)} />
          {leave.confirmDialog}
        </>
      }
      pinned={
        current ? null : (
          <SearchField
            value={query}
            onChange={search}
            label={FIND_CHAPTER_WORDS.searchLabel}
            placeholder={FIND_CHAPTER_WORDS.searchPlaceholder}
            disabled={!ready}
            // The cursor is in it when the search is all the page is for.
            autoFocus={
              ready && !relay && waiting.length === 0 && atSchool.length === 0
            }
            // Remounted once the reads are in, so `autoFocus` is read then.
            key={ready ? "ready" : "holding"}
          />
        )
      }
    >
      {!ready ? (
        <Skeleton label={FIND_CHAPTER_WORDS.title}>
          <Group aria-hidden="true">
            <SkeletonRow lead="thing" />
            <SkeletonRow lead="thing" />
          </Group>
        </Skeleton>
      ) : searching ? (
        <Results
          query={query}
          asked={asked}
          onJoin={(row) =>
            setOver({
              chapter: { name: directoryRowName(row), school: row.university },
            })
          }
          onStart={(row) =>
            found(choiceFromDirectoryRow(row, heldFoundingChoice()))
          }
          onAdd={(typed) => setAdding(organizationFromSearch(typed))}
        />
      ) : (
        <>
          {relay ? (
            <div className="fr:flex fr:flex-col fr:items-start fr:gap-3">
              <section
                aria-label={SIGN_IN_WORDS.relayCardTitle}
                className="fr:flex fr:flex-col fr:gap-1 fr:self-stretch fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3"
              >
                <h2 className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
                  {SIGN_IN_WORDS.relayCardTitle}
                </h2>
                <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                  {SIGN_IN_WORDS.relayCardLine}
                </p>
              </section>
              <Button
                variant="main"
                pending={leave.leaving === "sign-out"}
                onClick={() => void leave.signOut()}
              >
                {SIGN_IN_WORDS.signInAnotherWay}
              </Button>
            </div>
          ) : null}
          {current ? (
            <Section title={FIND_CHAPTER_WORDS.yours}>
              <Row
                lead={<Face name={current} shape="thing" />}
                title={current}
                label={JOIN_WORDS.open(current)}
                trailing={<S.open aria-hidden="true" className={OPEN_CLASS} />}
                onOpen={() => router.replace(HOME_PATH)}
              />
            </Section>
          ) : null}
          {waiting.length > 0 ? (
            <Section title={FIND_CHAPTER_WORDS.invited}>
              {waiting.map((offer) => (
                <Row
                  key={offer.token}
                  lead={<Face name={offer.chapter_name} shape="thing" />}
                  title={offer.chapter_name}
                  meta={JOIN_WORDS.inviteFrom(offer.invited_by ?? null)}
                  trailing={
                    <Button
                      size="small"
                      variant="main"
                      onClick={() =>
                        router.push(
                          `${JOIN_PATH}?token=${encodeURIComponent(offer.token)}`,
                        )
                      }
                    >
                      {JOIN_WORDS.joinInvite}
                    </Button>
                  }
                />
              ))}
            </Section>
          ) : null}
          {atSchool.length > 0 ? (
            <Section title={FIND_CHAPTER_WORDS.atYourSchool}>
              {atSchool.map((chapter) => (
                <Row
                  key={chapter.id}
                  lead={<Face name={chapter.name} shape="thing" />}
                  title={chapter.name}
                  meta={FIND_CHAPTER_WORDS.members(chapter.member_count)}
                  trailing={
                    <S.open aria-hidden="true" className={OPEN_CLASS} />
                  }
                  onOpen={() =>
                    setOver({ chapter: { name: chapter.name, school: null } })
                  }
                />
              ))}
            </Section>
          ) : null}
          <Group>
            <Row
              lead={<S.link aria-hidden="true" className={LEAD_CLASS} />}
              title={FIND_CHAPTER_WORDS.pasteLink}
              onOpen={() => setOver({ chapter: null })}
            />
            {current ? null : (
              // A council's officer starts it on this site (#5933): the
              // row opens its page here, so it carries no "In your
              // browser" and no arrow out, as the phone's row does.
              <Row
                lead={<S.council aria-hidden="true" className={LEAD_CLASS} />}
                title={START_COUNCIL_ENTRY.action}
                trailing={<S.open aria-hidden="true" className={OPEN_CLASS} />}
                href={START_COUNCIL_PATH}
              />
            )}
          </Group>
        </>
      )}
    </FindFrame>
  );
}

/** A titled group of rows: what is waiting, by kind. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={title} />
      <Group>{children}</Group>
    </section>
  );
}

/**
 * The directory's answer for what is typed. The skeleton shows only before
 * the first answer: after that, typing more keeps the last answer on
 * screen, dimmed in place while the next one is on its way (P4.2). The
 * search waits `timing.searchDebounce` after the last key before it asks
 * (`asked` is `query` after that wait).
 * The last row is always Add with what was typed, so a chapter the
 * directory doesn't know is one press away whatever it answered.
 */
function Results({
  query,
  asked,
  onJoin,
  onStart,
  onAdd,
}: {
  query: string;
  asked: string;
  onJoin: (row: ChapterDirectoryResult) => void;
  onStart: (row: ChapterDirectoryResult) => void;
  onAdd: (typed: string) => void;
}) {
  const search = useChapterDirectorySearch(asked);
  const typed = query.trim();
  const add = (
    <Group>
      <Row
        lead={<S.plus aria-hidden="true" className={LEAD_CLASS} />}
        title={FIND_CHAPTER_WORDS.add(typed)}
        onOpen={() => onAdd(typed)}
      />
    </Group>
  );
  if (search.isError) {
    return (
      <>
        <EmptyLine>{FIND_CHAPTER_WORDS.searchFailed}</EmptyLine>
        {add}
      </>
    );
  }
  // Before the first answer, and while what is typed has not been asked yet.
  if (search.isPending) {
    return (
      <>
        <Skeleton label={FIND_CHAPTER_WORDS.searching}>
          <Group aria-hidden="true">
            <SkeletonRow lead="thing" />
            <SkeletonRow lead="thing" />
          </Group>
        </Skeleton>
        {add}
      </>
    );
  }
  const rows = Array.isArray(search.data)
    ? (search.data as ChapterDirectoryResult[])
    : [];
  // An earlier query's answer, kept while this one's is out.
  const stale = search.isPlaceholderData && search.isFetching;
  return (
    <>
      <div
        data-testid="find-results"
        aria-busy={stale}
        className={stale ? "fr:opacity-in-flight" : undefined}
      >
        {rows.length === 0 ? (
          // An earlier query's empty answer says nothing about this one: the
          // line holds its place unseen until this query is answered.
          <div
            data-testid="find-nothing"
            aria-hidden={search.isPlaceholderData || undefined}
            className={search.isPlaceholderData ? "fr:invisible" : undefined}
          >
            <EmptyLine>{FIND_CHAPTER_WORDS.nothing}</EmptyLine>
          </div>
        ) : (
          <Group>
            {rows.map((row) => {
              const name = directoryRowName(row);
              return row.on_frapp ? (
                <Row
                  key={row.id}
                  lead={<Face name={name} shape="thing" />}
                  // The chapter is the end of the name, and what tells one row from
                  // the next: on a narrow screen it takes a second line, never "…".
                  title={directoryRowTitle(row)}
                  wrap
                  meta={row.university}
                  label={name}
                  trailing={
                    <S.open aria-hidden="true" className={OPEN_CLASS} />
                  }
                  onOpen={() => onJoin(row)}
                />
              ) : (
                <Row
                  key={row.id}
                  lead={<Face name={name} shape="thing" />}
                  // The chapter is the end of the name, and what tells one row from
                  // the next: on a narrow screen it takes a second line, never "…".
                  title={directoryRowTitle(row)}
                  wrap
                  meta={row.university}
                  label={`${FIND_CHAPTER_WORDS.startLabel(name)}, ${row.university}`}
                  trailing={
                    // The row is the control and says what it starts; the
                    // button is the same press, drawn where the eye looks.
                    <Button
                      size="small"
                      tabIndex={-1}
                      aria-hidden="true"
                      onClick={() => onStart(row)}
                    >
                      {FIND_CHAPTER_WORDS.start}
                    </Button>
                  }
                  onOpen={() => onStart(row)}
                />
              );
            })}
          </Group>
        )}
      </div>
      {add}
    </>
  );
}

/**
 * What opens over the page: a chapter that is already on Frapp, which says
 * joining takes an invite and leads to pasting one, or Paste an invite link
 * straight away. The dialog keeps the last chapter while it closes, so its
 * words don't empty on the way out.
 */
function LinkDialog({
  over,
  onClose,
}: {
  over: Over | null;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<Over>({ chapter: null });
  const [pasting, setPasting] = useState(false);
  const [was, setWas] = useState<Over | null>(null);
  if (over !== was) {
    setWas(over);
    if (over) {
      setShown(over);
      setPasting(over.chapter === null);
    }
  }
  const chapter = pasting ? null : shown.chapter;
  return (
    <Dialog
      open={over !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={chapter ? chapter.name : FIND_CHAPTER_WORDS.pasteLink}
      line={chapter?.school ?? undefined}
      actions={
        chapter ? (
          <>
            <Button size="small" onClick={onClose}>
              {FIND_CHAPTER_WORDS.close}
            </Button>
            <Button
              size="small"
              variant="main"
              onClick={() => setPasting(true)}
            >
              {FIND_CHAPTER_WORDS.pasteLink}
            </Button>
          </>
        ) : undefined
      }
    >
      {chapter ? (
        <p className="fr:m-0 fr:text-body fr:text-text-muted">
          {FIND_CHAPTER_WORDS.onFrappLine}
        </p>
      ) : (
        <OtherLinkForm autoFocus onClose={onClose} />
      )}
    </Dialog>
  );
}
