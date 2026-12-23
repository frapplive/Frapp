import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  ACCOUNT_PAGE_WORDS,
  SIGN_IN_WORDS,
  useChapterDirectorySearch,
  useDebouncedValue,
  useListChapters,
  useMySchoolChapters,
  usePendingInvites,
  useStartFunnel,
  type ChapterDirectoryResult,
  type RecordStartStep,
} from "@repo/hooks";
import {
  addChapterDraft,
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
import {
  FIND_CHAPTER_WORDS,
  JOIN_WORDS,
  SHELL_WORDS,
  START_COUNCIL_ENTRY,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useHoldSwipeBack } from "@/lib/back-target";
import { consumeRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { useBackToClose } from "@/lib/back-to-close";
import { useConnection } from "@/lib/connection/use-connection";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { useDeleteAccountDialog } from "../../settings/delete-account-dialog";
import { HOME_PATH } from "../../shell/places";
import { color, opacity, radius, size, space, text, timing } from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { SearchField } from "../../ui/field";
import type { MenuEntry } from "../../ui/menu";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { Sheet } from "../../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { Symbol } from "../../ui/symbol";
import { errorToast } from "../../ui/toast";
import { FOUND_FLOW_PATH, joinFlowPath } from "../join/join-paths";
import { OtherLinkForm } from "../join/other-link-form";
import { AddChapter } from "./add-chapter";
import { OnboardingFrame } from "../onboarding-frame";

/**
 * Start a council on the web (#5933): the phone has no screen for it since
 * the flip (#6460) removed the old app's council wizard, so the row opens
 * the web app's `/start-council` in the in-app browser, on the build's own
 * web origin (staging's on a staging build).
 */
export function startCouncilUrl(origin: string = webAppOrigin()): string {
  return `${origin}/start-council`;
}
/** Today's sign-in, for a visit here with no invite and no account. */
const SIGN_IN_PATH = "/sign-in";

/**
 * Find your chapter, on the phone (#8311): `/join` with no invite in hand,
 * for someone signed in with no chapter. Web's `find-chapter.tsx`.
 *
 * One search, pinned under the title, with the keyboard up when it is all
 * the page is for. What it shows and when is `@repo/hooks/find-chapter`'s,
 * as web's is. Before anything is typed the page shows what is already
 * waiting: an invite sent to the account's verified email, each with its
 * Join, and the chapters on Frapp at the person's school. Under them, the
 * other ways in: Paste an invite link, and Start a council, which says it
 * leaves for the browser (#5933).
 *
 * Typing asks the directory. A chapter already on Frapp opens its card,
 * which leads to joining (a chapter is one chapter: nobody starts a second
 * Kappa Tau Gamma by accident). One that isn't has Start, which goes to the
 * founder's path (`/found`) with that chapter. The last row adds what was
 * typed (Add your chapter), which replaced "Not listed".
 *
 * Sign out and Delete account are in the bar's menu: an account with no
 * chapter can't reach Settings, and Apple asks that an account made in the
 * app can be deleted in it (5.1.1(v), #2295).
 *
 * A member here for a second chapter (the switcher's Join another chapter)
 * gets their own chapter's row and the invites, with no search: founding is
 * for an account with no chapter.
 *
 * An account signed in with Apple's Hide My Email (#5775) with no chapter
 * and nothing waiting is told why first: the chapter knows the member by
 * another address, and Sign in another way signs out to sign-in.
 *
 * It records the start funnel's steps up to the chapter being picked
 * (`useFindChapterFunnel`).
 */
export function FindChapter() {
  const router = useRouter();
  const { status, userId, email, signOut } = useAuthSession();
  const signedIn = status === "authenticated";
  const chapters = useListChapters({ enabled: signedIn });
  const offers = usePendingInvites(signedIn ? userId : null);
  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const current =
    (memberships[0] as { chapter?: { name?: string | null } } | undefined)
      ?.chapter?.name ?? null;
  const known = signedIn && !chapters.isPending && !chapters.isError;
  const school = useMySchoolChapters({ enabled: known && !current });

  const [query, setQuery] = useState("");
  const [over, setOver] = useState<FindOver | null>(null);
  // Add your chapter is open, and what is typed in it, which Back to the
  // search keeps.
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<AddChapterDraft | null>(null);
  const [leaving, setLeaving] = useState(false);

  const { settled, waiting } = findChapterWaiting({
    known,
    current,
    userId,
    offers,
    school,
  });
  const { title, atSchool, relay, searching, focusSearch } = findChapterPage({
    ready: settled,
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

  const { isOffline } = useConnection();
  // Founding opens over this screen, so back here is a new arrival.
  const inFront = useIsFocused();
  const record = useStartFunnel({
    app: "mobile",
    enabled: signedIn && !isFirebaseTestLab(),
  });
  const hasChapter = known ? memberships.length > 0 : undefined;
  const funnel = useFindChapterFunnel({
    record,
    ready: settled,
    searching,
    adding: adding && draft !== null,
    hasChapter,
    chaptersError: chapters.isError ? chapters.error : null,
    searchError: answer.kind === "failed" ? search.error : null,
    offline: isOffline,
    inFront,
  });

  // The remembered invite was this account's, not the next one's. (The
  // chapter picked to start goes with every sign-out:
  // `clearProductQueryCache`.)
  const out = async () => {
    setLeaving(true);
    consumeRememberedInviteToken();
    try {
      await signOut();
    } catch {
      errorToast({
        line: TERMS_PROMPT_COPY.signOutFailed,
        track: "find-chapter: sign out failed",
        retry: () => void out(),
      });
    } finally {
      setLeaving(false);
    }
  };
  const deleting = useDeleteAccountDialog({ onDeleted: out });

  // Only an invite opens joining signed out; with none, sign in first.
  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  // Add your chapter is this route's state: Android's back and the iOS
  // swipe come back to the search, as its drawn Back does.
  const closeAdd = useCallback(() => setAdding(false), []);
  useBackToClose(adding, closeAdd);
  useHoldSwipeBack(adding);

  const found = (choice: FoundingChoice) => {
    holdFoundingChoice(choice);
    router.push(FOUND_FLOW_PATH);
  };

  const more: MenuEntry[] = [
    {
      label: SHELL_WORDS.signOut,
      detail: email ?? undefined,
      icon: "leave",
      disabled: leaving,
      onSelect: () => void out(),
    },
    {
      label: ACCOUNT_PAGE_WORDS.deleteAccount,
      icon: "delete",
      danger: true,
      disabled: leaving,
      onSelect: deleting.ask,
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

  if (signedIn && chapters.isError) {
    return (
      <>
        <OnboardingFrame
          label={FIND_CHAPTER_WORDS.title}
          title={FIND_CHAPTER_WORDS.title}
          // The way out stays: an account stuck here can still sign out.
          more={more}
        >
          <ErrorCard
            error={chapters.error}
            retrying={chapters.isFetching}
            onRetry={() => void chapters.refetch()}
          />
        </OnboardingFrame>
        {deleting.dialog}
      </>
    );
  }

  return (
    <>
      <OnboardingFrame
        label={title}
        title={title}
        more={more}
        pinned={
          current ? null : (
            <SearchField
              value={query}
              onChange={setQuery}
              label={FIND_CHAPTER_WORDS.searchLabel}
              placeholder={FIND_CHAPTER_WORDS.searchPlaceholder}
              disabled={!settled}
              // The keyboard is up when the search is all the page is for.
              autoFocus={focusSearch}
              // Remounted once the reads are in, so `autoFocus` is read then.
              key={settled ? "ready" : "holding"}
            />
          )
        }
      >
        {!settled ? (
          <Skeleton label={FIND_CHAPTER_WORDS.title}>
            <SkeletonRow />
            <SkeletonRow />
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
                chapter: {
                  name: directoryRowName(row),
                  school: row.university,
                },
              });
            }}
            onStart={(row) => {
              funnel.found("directory");
              found(choiceFromDirectoryRow(row, heldFoundingChoice()));
            }}
            onAdd={() => {
              funnel.found("by-hand");
              setDraft(addChapterDraft(typed, draft));
              setAdding(true);
            }}
          />
        ) : (
          <>
            {relay ? (
              <View style={styles.relay}>
                <View
                  accessible
                  accessibilityLabel={`${SIGN_IN_WORDS.relayCardTitle}. ${SIGN_IN_WORDS.relayCardLine}`}
                  style={styles.card}
                >
                  <Text style={styles.cardTitle}>
                    {SIGN_IN_WORDS.relayCardTitle}
                  </Text>
                  <Text style={styles.cardLine}>
                    {SIGN_IN_WORDS.relayCardLine}
                  </Text>
                </View>
                <Button
                  wide
                  variant="main"
                  label={SIGN_IN_WORDS.signInAnotherWay}
                  pending={leaving}
                  onPress={() => void out()}
                />
              </View>
            ) : null}
            {current ? (
              <View>
                <SectionHeader title={FIND_CHAPTER_WORDS.yours} />
                <Group>
                  <Row
                    lead={<Face name={current} shape="thing" />}
                    title={current}
                    label={JOIN_WORDS.open(current)}
                    track="find-chapter: open my chapter"
                    trailing={
                      <Symbol name="open" size="small" tint={color.textFaint} />
                    }
                    onOpen={() => router.replace(HOME_PATH)}
                  />
                </Group>
              </View>
            ) : null}
            {waiting.length > 0 ? (
              <View>
                <SectionHeader title={FIND_CHAPTER_WORDS.invited} />
                <Group>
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
                          label={JOIN_WORDS.joinInvite}
                          onPress={() => {
                            funnel.goBy("invite");
                            router.push(joinFlowPath(offer.token));
                          }}
                        />
                      }
                    />
                  ))}
                </Group>
              </View>
            ) : null}
            {atSchool.length > 0 ? (
              <View>
                <SectionHeader title={FIND_CHAPTER_WORDS.atYourSchool} />
                <Group>
                  {atSchool.map((chapter) => (
                    <Row
                      key={chapter.id}
                      lead={<Face name={chapter.name} shape="thing" />}
                      title={chapter.name}
                      meta={FIND_CHAPTER_WORDS.members(chapter.member_count)}
                      trailing={
                        <Symbol
                          name="open"
                          size="small"
                          tint={color.textFaint}
                        />
                      }
                      track="find-chapter: chapter at my school"
                      onOpen={() =>
                        setOver({
                          chapter: { name: chapter.name, school: null },
                        })
                      }
                    />
                  ))}
                </Group>
              </View>
            ) : null}
            <Group>
              <Row
                lead={<Symbol name="link" tint={color.textMuted} />}
                title={FIND_CHAPTER_WORDS.pasteLink}
                track="find-chapter: paste an invite link"
                onOpen={() => setOver({ chapter: null })}
              />
              {current ? null : (
                // A council's officer starts it on the web (#5933).
                <Row
                  lead={<Symbol name="council" tint={color.textMuted} />}
                  title={START_COUNCIL_ENTRY.action}
                  meta={FIND_CHAPTER_WORDS.inBrowser}
                  trailing={
                    <Symbol name="opens" size="small" tint={color.textMuted} />
                  }
                  track="find-chapter: start a council"
                  onOpen={() => {
                    funnel.goBy("start-council");
                    void WebBrowser.openBrowserAsync(startCouncilUrl());
                  }}
                />
              )}
            </Group>
          </>
        )}
      </OnboardingFrame>
      <LinkSheet
        over={over}
        onClose={() => setOver(null)}
        record={record}
        hasChapter={hasChapter}
      />
      {deleting.dialog}
    </>
  );
}

/**
 * The directory's answer for what is typed, as `useDirectoryAnswer` reads
 * it. The skeleton shows only before the first answer: after that, typing
 * more keeps the last answer on screen, dimmed in place until the next one
 * lands. A search that failed says so and offers to ask again.
 * The last row is always Add with what was typed, so a chapter the
 * directory doesn't know is one tap away whatever it answered.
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
        lead={<Symbol name="plus" tint={color.textMuted} />}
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
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
        {add}
      </>
    );
  }
  return (
    <>
      <View
        testID="find-results"
        accessibilityState={{ busy: answer.behind }}
        style={answer.kind === "rows" && answer.behind && styles.stale}
      >
        {answer.kind === "nothing" ? (
          // An earlier query's empty answer says nothing about this one: the
          // line holds its place unseen until this query is answered.
          <View
            testID="find-nothing"
            style={answer.behind && styles.unanswered}
            accessibilityElementsHidden={answer.behind}
            importantForAccessibility={
              answer.behind ? "no-hide-descendants" : "auto"
            }
          >
            <EmptyLine line={FIND_CHAPTER_WORDS.nothing} />
          </View>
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
                  label={`${name}, ${row.university}`}
                  trailing={
                    <Symbol name="open" size="small" tint={color.textFaint} />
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
                    <Button
                      size="small"
                      label={FIND_CHAPTER_WORDS.start}
                      onPress={() => onStart(row)}
                    />
                  }
                  track="find-chapter: start chapter"
                  onOpen={() => onStart(row)}
                />
              );
            })}
          </Group>
        )}
      </View>
      {add}
    </>
  );
}

/**
 * What opens over the page (`useFindOver`): a chapter that is already on
 * Frapp, which says joining takes an invite and leads to pasting one, or
 * Paste an invite link straight away.
 */
function LinkSheet({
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
    <Sheet
      open={over !== null}
      onClose={onClose}
      title={chapter ? chapter.name : FIND_CHAPTER_WORDS.pasteLink}
      track={
        chapter ? "find-chapter: chapter on Frapp" : "find-chapter: paste link"
      }
      meta={chapter?.school ?? undefined}
    >
      {chapter ? (
        <View style={styles.sheet}>
          <Text style={styles.sheetLine}>{FIND_CHAPTER_WORDS.onFrappLine}</Text>
          <Button
            wide
            variant="main"
            label={FIND_CHAPTER_WORDS.pasteLink}
            onPress={paste}
          />
        </View>
      ) : (
        <OtherLinkForm autoFocus record={record} hasChapter={hasChapter} />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stale: { opacity: opacity.inFlight },
  unanswered: { opacity: opacity.hidden },
  relay: { gap: space[3], paddingHorizontal: size.screenInset },
  card: {
    gap: space[1],
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  cardTitle: { ...text("label", "semibold"), color: color.text },
  cardLine: { ...text("meta"), color: color.textMuted },
  sheet: { gap: space[4] },
  sheetLine: { ...text("body"), color: color.textMuted },
});
