import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { formatMessageTime } from "@repo/formatting";
import {
  suggestionChapterBars,
  suggestionWhen,
  suggestionWho,
} from "@repo/hooks/suggestions-board";
import {
  useSuggestion,
  useSuggestionUpvoters,
  useSuggestionUpvote,
} from "@repo/hooks/use-suggestions";
import {
  moreLabel,
  SUGGESTION_WORDS as WORDS,
  type Suggestion,
  type SuggestionCard,
  type SuggestionComment,
} from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import {
  ConversationFrame,
  ConversationStage,
  InRoom,
  WithConversationRoom,
} from "../chat/screen-channel";
import { SUGGESTION_ID_PARAM, suggestionScreenPath } from "../shell/places";
import { color, radius, scrollbar, size, space, text } from "@repo/theme/phone";
import { emojiText } from "../ui/emoji";
import { BackInBar } from "../ui/drop-foot";
import { LongPress, type MenuEntry, MoreMenu } from "../ui/menu";
import { ProgressBar } from "../ui/progress";
import { PullToRefresh } from "../ui/pull-to-refresh";
import { LinkButton } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonRow,
  SkeletonWords,
} from "../ui/states";
import { tellAs } from "../ui/toast";
import { StateSymbol, UpvoteButton, UpvoterFaces, WhoFace } from "./parts";
import { SuggestionComposer } from "./suggestion-composer";
import { SuggestionFormSheet } from "./suggestion-form-sheet";
import { useSuggestionMenus } from "./use-suggestion-menus";

const TELL_UPVOTE = tellAs("suggestions: upvote");

/**
 * One suggestion on the phone (#8869), web's `suggestion-pane.tsx`: what it
 * asks for, who in your chapter wants it, and what every chapter says about
 * it, with the comment box at its foot. Frapp's team sees each chapter's
 * upvotes instead, and its box answers as Frapp. It stands in a
 * conversation's frame, as a thread does, with its title and menu in its
 * content; holding a comment opens its menu.
 */
export function SuggestionScreen({
  id,
  editOnArrival = false,
}: {
  id: string;
  /** The list's own Edit: it opens into the form. */
  editOnArrival?: boolean;
}) {
  const router = useRouter();
  const { read, suggestion, gone, movedTo, ...opened } = useSuggestion(id);
  const card = gone ? null : opened.card;
  // Only Frapp's team is told how many chapters.
  const team = card !== null && card.upvote_chapters !== null;
  const upvote = useSuggestionUpvote(TELL_UPVOTE);
  const [editing, setEditing] = useState(editOnArrival);
  useEffect(() => {
    if (movedTo) router.setParams({ [SUGGESTION_ID_PARAM]: movedTo });
  }, [movedTo, router]);
  const menus = useSuggestionMenus({
    team,
    onEdit: () => setEditing(true),
    onGone: () => router.back(),
    onMerged: (_from, into) =>
      router.setParams({ [SUGGESTION_ID_PARAM]: into }),
  });

  const list = useRef<ScrollView>(null);
  const comments = suggestion?.thread.length ?? null;
  const mineLast = suggestion?.thread.at(-1)?.mine ?? false;
  const counted = useRef(comments);
  const goToEnd = useRef(false);
  // One you just sent is brought into view; anyone else's is left where it is.
  useEffect(() => {
    const before = counted.current;
    counted.current = comments;
    if (before !== null && comments !== null && comments > before && mineLast) {
      goToEnd.current = true;
    }
  }, [comments, mineLast]);

  let body;
  if (gone) {
    body = (
      <InRoom>
        <EmptyLine line={WORDS.gone} />
      </InRoom>
    );
  } else if (read.isError && !suggestion) {
    body = (
      <InRoom>
        <ErrorCard
          title={WORDS.oneFailed}
          error={read.error}
          retrying={read.isFetching}
          onRetry={() => void read.refetch()}
        />
      </InRoom>
    );
  } else if (!card) {
    body = (
      <InRoom style={styles.waiting}>
        <Skeleton label={WORDS.loadingOne}>
          <SkeletonWords size="title" width="long" />
          <SkeletonRow />
        </Skeleton>
      </InRoom>
    );
  } else {
    body = (
      <WithConversationRoom>
        {(room) => (
          <ScrollView
            ref={list}
            accessibilityLabel={WORDS.one}
            style={styles.fill}
            contentContainerStyle={[
              styles.content,
              {
                paddingTop: room.top + space[2],
                paddingBottom: room.bottom + space[4],
              },
            ]}
            scrollIndicatorInsets={{ top: room.top, bottom: room.bottom }}
            indicatorStyle={scrollbar.indicatorOnPhone}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            refreshControl={<PullToRefresh progressViewOffset={room.top} />}
            onContentSizeChange={() => {
              if (!goToEnd.current) return;
              goToEnd.current = false;
              list.current?.scrollToEnd({ animated: true });
            }}
          >
            <Ask
              card={card}
              suggestion={suggestion}
              entries={menus.cardMenu(card)}
            />
            {suggestion?.chapters ? (
              <ChapterUpvotes suggestion={suggestion} />
            ) : team ? null : (
              <Upvotes card={card} onUpvote={upvote} />
            )}
            {suggestion ? (
              <Thread suggestion={suggestion} menuFor={menus.commentMenu} />
            ) : (
              <Skeleton label={WORDS.loadingOne}>
                <SkeletonRow />
              </Skeleton>
            )}
          </ScrollView>
        )}
      </WithConversationRoom>
    );
  }

  return (
    <>
      <ConversationFrame backTo={WORDS.title}>
        <KeyboardAvoidingArea style={styles.fill} atScreenBottom>
          <ConversationStage
            foot={
              suggestion && !gone ? (
                <SuggestionComposer
                  key={suggestion.id}
                  id={suggestion.id}
                  asFrapp={team}
                />
              ) : (
                <BackInBar />
              )
            }
          >
            {body}
          </ConversationStage>
        </KeyboardAvoidingArea>
      </ConversationFrame>
      {menus.dialogs}
      {editing && suggestion?.mine && !gone ? (
        <SuggestionFormSheet
          editing={suggestion}
          onClose={() => setEditing(false)}
          onSaved={() => setEditing(false)}
          onOpen={(other) => router.push(suggestionScreenPath(other))}
          onUpvote={upvote}
        />
      ) : null}
    </>
  );
}

/** What it asks for, whose it is, and the details if there are any. */
function Ask({
  card,
  suggestion,
  entries,
}: {
  card: SuggestionCard;
  suggestion: Suggestion | null;
  entries: readonly MenuEntry[];
}) {
  return (
    <View style={styles.ask}>
      <View style={styles.head}>
        <Text
          accessibilityRole="header"
          accessibilityLabel={card.title}
          style={styles.title}
        >
          {emojiText(card.title, "displaySmall")}
        </Text>
        <MoreMenu label={moreLabel(WORDS.one)} entries={entries} />
      </View>
      <View style={styles.by}>
        <WhoFace author={card.author} />
        <Text style={styles.byline}>
          <Text style={styles.who}>{suggestionWho(card)}</Text>
          {" · "}
          {suggestionWhen(suggestion ?? card)}
        </Text>
        <StateSymbol state={card.state} worded />
      </View>
      {suggestion?.details ? (
        <Text accessibilityLabel={suggestion.details} style={styles.words}>
          {emojiText(suggestion.details, "body")}
        </Text>
      ) : null}
    </View>
  );
}

/** Your upvote, and who else in your chapter gave one. */
function Upvotes({
  card,
  onUpvote,
}: {
  card: SuggestionCard;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const who = useSuggestionUpvoters(card);
  return (
    <View style={styles.upvotes}>
      <UpvoteButton card={card} onUpvote={onUpvote} />
      <UpvoterFaces card={card} />
      {who ? <Text style={styles.upvoters}>{who}</Text> : null}
    </View>
  );
}

/** Every chapter's upvotes, most first: what Frapp's team decides by. */
function ChapterUpvotes({ suggestion }: { suggestion: Suggestion }) {
  const [all, setAll] = useState(false);
  const { bars, more } = suggestionChapterBars(suggestion, all);
  return (
    <View style={styles.chapters}>
      <Text style={styles.chaptersLine}>
        <Text style={styles.strong}>{WORDS.upvotes}</Text>
        {`  ${WORDS.people(suggestion.upvotes)} · ${WORDS.chapters(suggestion.chapters?.length ?? 0)}`}
      </Text>
      {bars.map((chapter, at) => (
        <View
          // Two chapters can share a name.
          key={`${chapter.name}:${at}`}
          accessible
          accessibilityLabel={`${chapter.name}, ${WORDS.upvoteCount(chapter.upvotes)}`}
          style={styles.chapter}
        >
          <Text numberOfLines={1} style={styles.chapterName}>
            {chapter.name}
          </Text>
          <View style={styles.fill}>
            <ProgressBar share={chapter.share} fill={color.textMuted} />
          </View>
          <Text style={styles.chapterCount}>
            {chapter.upvotes.toLocaleString("en-US")}
          </Text>
        </View>
      ))}
      {more > 0 ? (
        <LinkButton
          label={WORDS.moreChapters(more)}
          track="More chapters"
          onPress={() => setAll(true)}
        />
      ) : null}
    </View>
  );
}

/** What every chapter says about it, oldest first. */
function Thread({
  suggestion,
  menuFor,
}: {
  suggestion: Suggestion;
  menuFor: (card: SuggestionCard, comment: SuggestionComment) => MenuEntry[];
}) {
  if (suggestion.thread.length === 0) return null;
  return (
    <View style={styles.thread}>
      {suggestion.thread.map((comment) => (
        <Comment
          key={comment.id}
          comment={comment}
          entries={menuFor(suggestion, comment)}
        />
      ))}
    </View>
  );
}

function Comment({
  comment,
  entries,
}: {
  comment: SuggestionComment;
  entries: readonly MenuEntry[];
}) {
  const who = suggestionWho(comment);
  const when = formatMessageTime(comment.created_at);
  return (
    <LongPress
      entries={entries}
      label={`${who}, ${when}. ${comment.body}`}
      track="Suggestion comment"
      style={styles.comment}
    >
      <WhoFace
        author={comment.author}
        fromTeam={comment.from_team}
        person={comment.person}
        size="medium"
      />
      <View style={styles.fill}>
        <Text style={styles.commentHead}>
          <Text
            style={[styles.commentWho, comment.from_team && styles.fromFrapp]}
          >
            {who}
          </Text>
          {/* One piece, so "PM" is never left alone on a line. */}
          {`  ${when.replaceAll(" ", "\u00a0")}`}
        </Text>
        <Text style={styles.words}>{emojiText(comment.body, "body")}</Text>
      </View>
    </LongPress>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  waiting: { paddingHorizontal: size.screenInset },
  content: { paddingHorizontal: size.screenInset, gap: space[4] },
  ask: { gap: space[3] },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  title: { flex: 1, ...text("displaySmall"), color: color.text },
  by: { flexDirection: "row", alignItems: "center", gap: space[2.5] },
  byline: { flex: 1, ...text("meta"), color: color.textMuted },
  who: { ...text("meta", "semibold"), color: color.text },
  words: { ...text("body"), color: color.text },
  upvotes: { flexDirection: "row", alignItems: "center", gap: space[3] },
  upvoters: { flex: 1, ...text("small"), color: color.textMuted },
  chapters: { alignItems: "flex-start", gap: space[2] },
  chaptersLine: { ...text("label"), color: color.textMuted },
  strong: text("label", "semibold"),
  chapter: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
  },
  chapterName: { flex: 1, ...text("label"), color: color.text },
  // One width for every count, so the bars start and end together.
  chapterCount: {
    ...text("label", "semibold"),
    minWidth: space[7],
    textAlign: "right",
    color: color.text,
  },
  // A comment's own padding is its held patch's, so the list outdents by it.
  thread: {
    gap: space[1],
    marginHorizontal: -space[2],
    paddingTop: space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  comment: {
    flexDirection: "row",
    gap: space[2.5],
    padding: space[2],
    borderRadius: radius.control,
  },
  commentHead: { ...text("small"), color: color.textMuted },
  commentWho: { ...text("label", "semibold"), color: color.text },
  fromFrapp: { color: color.houseGold },
});
