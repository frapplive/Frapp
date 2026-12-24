"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ACCOUNT_PAGE_WORDS,
  SIGN_IN_WORDS,
  useChapterDirectorySearch,
  useDebouncedValue,
  useListChapters,
  useMyPermissions,
  useMySchoolChapters,
  usePendingInvites,
  useStartFunnel,
  type ChapterDirectoryResult,
  type RecordStartStep,
} from "@repo/hooks";
import {
  addChapterDraft,
  addChapterDraftFromChoice,
  findChapterPage,
  findChapterWaiting,
  useDirectoryAnswer,
  useFindChapterFunnel,
  useFindOver,
  type AddChapterDraft,
  type DirectoryAnswer,
  type FindOver,
} from "@repo/hooks/find-chapter";
import {
  choiceFromDirectoryRow,
  directoryRowName,
  directoryRowTitle,
  heldFoundingChoice,
  holdFoundingChoice,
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
import { useNetwork } from "@/lib/providers/network-provider";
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
import { type ActionFailure, useFailureToast } from "../../ui/failure-toast";
import { SearchField } from "../../ui/field";
import type { MenuEntry } from "../../ui/menu";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { S } from "../../ui/symbol";
import { useJoinSession } from "../join/join-session";
import { OtherLinkForm } from "../join/other-link-form";
import { AddChapter } from "./add-chapter";
import { OnboardingFrame } from "../onboarding-frame";

/**
 * Where the address keeps what is typed in the search, so coming back from
 * the founder's path (its Back, the browser's) or a reload finds the search
 * as it was left, as the phone's page does by staying under `/found`.
 */
const SEARCH_KEY = "q";
/**
 * Add your chapter's address: the search's, with this. It draws its own
 * Back, so it is an entry of its own (every page has its own address): the browser's Back
 * lands on the search, and Back from the founder's colour step on the form.
 */
const ADD_KEY = "add";
/** Marks the entry Add your chapter pushed, so its Back knows the search is under it. */
const ADD_PUSHED = "frappFindAdd";

/** This page's address with the search and Add your chapter as given. */
function addressWith(query: string, adding: boolean): URL {
  const url = new URL(window.location.href);
  if (query) url.searchParams.set(SEARCH_KEY, query);
  else url.searchParams.delete(SEARCH_KEY);
  if (adding) url.searchParams.set(ADD_KEY, "1");
  else url.searchParams.delete(ADD_KEY);
  return url;
}

/** A row's leading symbol, and the arrow at a row's end. */
const LEAD_CLASS = "fr:size-icon fr:text-text-muted";
const OPEN_CLASS = "fr:size-icon-small fr:text-text-faint";

/**
 * The form an address with Add your chapter opens on when the page has none
 * of its own: the one the founder's choice was made from, or a new one for
 * what was searched.
 */
function draftToComeBackTo(query: string): AddChapterDraft {
  return addChapterDraft(
    query,
    addChapterDraftFromChoice(heldFoundingChoice(), query),
  );
}

/**
 * Find your chapter, on web (#8311): `/join` with no invite in hand, for
 * someone signed in with no chapter. The phone's `find-chapter.tsx`.
 *
 * One search, at the top of the column under the title, with the cursor in
 * it when it is all the page is for. What it shows and when is
 * `@repo/hooks/find-chapter`'s, as the phone's is. Before anything is typed the page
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
 *
 * It records the start funnel's steps up to the chapter being picked
 * (`useFindChapterFunnel`).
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
  const type = (next: string) => {
    setQuery(next);
    // In place: typing adds no entry to go back through.
    window.history.replaceState(null, "", addressWith(next, false));
  };
  const [over, setOver] = useState<FindOver | null>(null);
  // Add your chapter is open (the address says so), and what is typed in
  // it, which Back to the search keeps. A page that comes back from the
  // founder's path was taken down meanwhile: its form is read back from the
  // choice it made.
  const [adding, setAdding] = useState(() => searchParams.has(ADD_KEY));
  const [draft, setDraft] = useState<AddChapterDraft | null>(() =>
    searchParams.has(ADD_KEY) ? draftToComeBackTo(query) : null,
  );
  useEffect(() => {
    // The browser's Back and Forward between the search and the form.
    const moved = () => {
      const params = new URL(window.location.href).searchParams;
      const on = params.has(ADD_KEY);
      if (on) {
        setDraft(
          (kept) => kept ?? draftToComeBackTo(params.get(SEARCH_KEY) ?? ""),
        );
      }
      setAdding(on);
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);
  const openAdd = () => {
    setDraft(addChapterDraft(query, draft));
    setAdding(true);
    window.history.pushState(
      { [ADD_PUSHED]: true },
      "",
      addressWith(query, true),
    );
  };
  const closeAdd = useCallback(() => {
    // Opened from the search on this visit: the search is the entry under
    // it. Otherwise (a reload's address pasted elsewhere) it becomes it.
    if (window.history.state?.[ADD_PUSHED]) window.history.back();
    else {
      window.history.replaceState(null, "", addressWith(query, false));
      setAdding(false);
    }
  }, [query]);

  const [leaveFailed, setLeaveFailed] = useState<
    (ActionFailure & { of: "sign-out" | "delete" }) | null
  >(null);
  const leave = useLeaveAccount({
    onFailed: (line, signOutFailed) =>
      setLeaveFailed(
        signOutFailed
          ? {
              line: TERMS_PROMPT_COPY.signOutFailed,
              retry: true,
              of: "sign-out",
            }
          : { line, retry: true, of: "delete" },
      ),
  });
  function signOut() {
    setLeaveFailed(null);
    void leave.signOut();
  }
  // Deleting asks again first, as the menu's row does.
  function askToDelete() {
    setLeaveFailed(null);
    leave.askToDelete();
  }
  useFailureToast(leaveFailed, {
    track: "find-chapter: leaving failed",
    retry: leaveFailed?.of === "delete" ? askToDelete : signOut,
  });
  const leaving = leave.leaving !== null;
  useEffect(() => {
    // What was searched for was this account's: it leaves the address, so
    // the browser's Back after signing out can't hand it to the next one.
    if (leaving) window.history.replaceState(null, "", addressWith("", false));
  }, [leaving]);

  const { settled, waiting } = findChapterWaiting({
    known,
    current,
    userId,
    offers,
    school,
    // A member who might step aside is held until their role is read.
    holding: permissions.isLoading,
  });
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

  // A member on their way to their chapter sees the page still loading.
  const ready = settled && !skip;
  const { title, atSchool, relay, searching, focusSearch } = findChapterPage({
    ready,
    current,
    email,
    waiting,
    school,
    query,
  });
  // What the directory is asked: what is typed, once typing has paused.
  const typed = query.trim();
  const asked = useDebouncedValue(typed, timing.searchDebounce);
  const search = useChapterDirectorySearch(asked, { enabled: searching });
  const answer = useDirectoryAnswer({ on: searching, typed, asked, search });

  const { isOffline } = useNetwork();
  const record = useStartFunnel({ app: "web", enabled: signedIn });
  const hasChapter = known ? memberships.length > 0 : undefined;
  const funnel = useFindChapterFunnel({
    record,
    ready,
    searching,
    adding: signedIn && adding && draft !== null,
    hasChapter,
    chaptersError: chapters.isError ? chapters.error : null,
    searchError: answer.kind === "failed" ? search.error : null,
    offline: isOffline,
  });

  // Signing out ends on a full page load (`useLeaveAccount`), which takes
  // the chapter picked to start with it.
  const more: MenuEntry[] = [
    {
      label: SHELL_WORDS.signOut,
      detail: email ?? undefined,
      icon: <S.leave />,
      disabled: leaving,
      onSelect: signOut,
    },
    {
      label: ACCOUNT_PAGE_WORDS.deleteAccount,
      icon: <S.delete />,
      danger: true,
      disabled: leaving,
      onSelect: askToDelete,
    },
  ];

  if (adding && draft) {
    return (
      <AddChapter
        draft={draft}
        onChange={setDraft}
        onBack={closeAdd}
        onChoose={(choice) => {
          funnel.described();
          found(choice);
        }}
      />
    );
  }

  if (session.state === "failed" || (signedIn && chapters.isError)) {
    return (
      <OnboardingFrame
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
      </OnboardingFrame>
    );
  }

  return (
    <OnboardingFrame
      label={title}
      title={title}
      more={more}
      layers={
        <>
          <LinkDialog
            over={over}
            onClose={() => setOver(null)}
            record={record}
            hasChapter={hasChapter}
          />
          {leave.confirmDialog}
        </>
      }
      pinned={
        current ? null : (
          <SearchField
            value={query}
            onChange={type}
            label={FIND_CHAPTER_WORDS.searchLabel}
            placeholder={FIND_CHAPTER_WORDS.searchPlaceholder}
            disabled={!ready}
            // The cursor is in it when the search is all the page is for.
            autoFocus={focusSearch}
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
          typed={typed}
          answer={answer}
          failure={search.error}
          retrying={search.isFetching}
          onRetry={() => void search.refetch()}
          onJoin={(row) => {
            funnel.foundOnFrapp();
            setOver({
              chapter: { name: directoryRowName(row), school: row.university },
            });
          }}
          onStart={(row) => {
            funnel.found("directory");
            found(choiceFromDirectoryRow(row, heldFoundingChoice()));
          }}
          onAdd={() => {
            funnel.found("by-hand");
            openAdd();
          }}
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
                onClick={signOut}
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
                track="find-chapter: open my chapter"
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
                      onClick={() => {
                        funnel.goBy("invite");
                        router.push(
                          `${JOIN_PATH}?token=${encodeURIComponent(offer.token)}`,
                        );
                      }}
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
                  track="find-chapter: chapter at my school"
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
              track="find-chapter: paste an invite link"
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
                track="find-chapter: start a council"
                href={START_COUNCIL_PATH}
                onFollow={() => funnel.goBy("start-council")}
              />
            )}
          </Group>
        </>
      )}
    </OnboardingFrame>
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
 * The directory's answer for what is typed, as `useDirectoryAnswer` reads
 * it. The skeleton shows only before the first answer: after that, typing
 * more keeps the last answer on screen, dimmed in place until the next one
 * lands. A search that failed says so and offers to ask again.
 * The last row is always Add with what was typed, so a chapter the
 * directory doesn't know is one press away whatever it answered.
 */
function Results({
  typed,
  answer,
  failure,
  retrying,
  onRetry,
  onJoin,
  onStart,
  onAdd,
}: {
  typed: string;
  answer: DirectoryAnswer;
  failure: unknown;
  retrying: boolean;
  onRetry: () => void;
  onJoin: (row: ChapterDirectoryResult) => void;
  onStart: (row: ChapterDirectoryResult) => void;
  onAdd: () => void;
}) {
  const add = (
    <Group>
      <Row
        lead={<S.plus aria-hidden="true" className={LEAD_CLASS} />}
        title={FIND_CHAPTER_WORDS.add(typed)}
        track="find-chapter: add your chapter"
        onOpen={onAdd}
      />
    </Group>
  );
  if (answer.kind === "failed") {
    return (
      <>
        <ErrorCard
          title={FIND_CHAPTER_WORDS.searchFailed}
          error={failure}
          retrying={retrying}
          onRetry={onRetry}
        />
        {add}
      </>
    );
  }
  // Before the first answer, and while what is typed has not been asked yet.
  if (answer.kind !== "rows" && answer.kind !== "nothing") {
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
  const dimmed = answer.kind === "rows" && answer.behind;
  return (
    <>
      <div
        data-testid="find-results"
        aria-busy={answer.behind}
        className={dimmed ? "fr:opacity-in-flight" : undefined}
      >
        {answer.kind === "nothing" ? (
          // An earlier query's empty answer says nothing about this one: the
          // line holds its place unseen until this query is answered.
          <div
            data-testid="find-nothing"
            aria-hidden={answer.behind || undefined}
            className={answer.behind ? "fr:invisible" : undefined}
          >
            <EmptyLine>{FIND_CHAPTER_WORDS.nothing}</EmptyLine>
          </div>
        ) : (
          <Group>
            {answer.rows.map((row) => {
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
                  track="find-chapter: chapter on Frapp"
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
                  track="find-chapter: start chapter"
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
 * What opens over the page (`useFindOver`): a chapter that is already on
 * Frapp, which says joining takes an invite and leads to pasting one, or
 * Paste an invite link straight away.
 */
function LinkDialog({
  over,
  onClose,
  record,
  hasChapter,
}: {
  over: FindOver | null;
  onClose: () => void;
  record: RecordStartStep;
  hasChapter: boolean | undefined;
}) {
  const { chapter, paste } = useFindOver(over);
  return (
    <Dialog
      open={over !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={chapter ? chapter.name : FIND_CHAPTER_WORDS.pasteLink}
      track={
        chapter ? "find-chapter: chapter on Frapp" : "find-chapter: paste link"
      }
      line={chapter?.school ?? undefined}
      actions={
        chapter ? (
          <>
            <Button size="small" onClick={onClose}>
              {FIND_CHAPTER_WORDS.close}
            </Button>
            <Button size="small" variant="main" onClick={paste}>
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
        <OtherLinkForm
          autoFocus
          onClose={onClose}
          record={record}
          hasChapter={hasChapter}
        />
      )}
    </Dialog>
  );
}
