import { type ReactNode, useEffect } from "react";
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type {
  FindFlow,
  FindResults,
  FoundChapter,
} from "@repo/hooks/use-find-flow";
import type { FindSchools, FoundSchool } from "@repo/hooks/use-typed-school";
import { START_WORDS } from "@repo/validation";
import {
  color,
  elevation,
  opacity,
  radius,
  size,
  space,
  text,
} from "../../theme";
import { pressState, pressTag } from "../../ui/press-name";
import { useUi } from "../../ui/provider";
import { Skeleton, SkeletonWords } from "../../ui/states";
import { Symbol } from "../../ui/symbol";
import { touchReach } from "../../ui/touch";
import type { Leaving } from "../leaving";

/**
 * A card standing on the panel, over the house. What is in it scrolls when
 * there is more than the space above the keyboard has room for; `foot` stays.
 */
export function Card({
  children,
  foot,
}: {
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <ScrollView
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
        overScrollMode="never"
      >
        {children}
      </ScrollView>
      {foot}
    </View>
  );
}

/** At the end of a line that opens something. */
export function Opens() {
  return <Symbol name="open" tint={color.textMuted} />;
}

/** A line of a card that opens something. */
export function CardRow({
  track,
  label,
  ruled = false,
  onPress,
  children,
}: {
  track: string;
  /** All of it, for a screen reader. */
  label: string;
  /** Under another. */
  ruled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        ruled && styles.ruled,
        pressed && styles.rowPressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function RowWords({
  title,
  detail,
  status,
}: {
  title: string;
  detail?: string | null;
  status?: string;
}) {
  return (
    <View style={styles.words}>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      {detail ? (
        <Text style={styles.detail} numberOfLines={2}>
          {detail}
        </Text>
      ) : null}
      {status ? <Text style={styles.status}>{status}</Text> : null}
    </View>
  );
}

/**
 * The schools on Frapp's own list that what is typed could be. A tap is the
 * answer, and goes on.
 */
export function Schools({
  rows,
  behind,
  onPick,
}: FindSchools & { onPick: (school: FoundSchool) => void }) {
  useSaidAloud(behind ? null : START_WORDS.schoolCount(rows.length));
  return (
    <Card>
      <View
        testID="find-schools"
        accessibilityState={{ busy: behind }}
        style={behind && styles.behind}
      >
        {rows.map((school, index) => (
          <View key={school.id} style={index > 0 && styles.ruled}>
            <CardRow
              track="find-chapter: pick a school"
              label={[school.name, school.short].filter(Boolean).join(", ")}
              onPress={() => onPick(school)}
            >
              <RowWords title={school.name} detail={school.short} />
            </CardRow>
          </View>
        ))}
      </View>
    </Card>
  );
}

/**
 * What the search found, with adding what was typed always under it, whatever
 * it answered.
 */
export function Results({ flow }: { flow: FindFlow }) {
  const { results } = flow;
  useSaidAloud(countOf(results));
  if (!results) return null;
  const { state, rows, behind, add } = results;
  const none = state === "answered" && rows.length === 0;
  // As tall as the answer that there is none, so the card doesn't jump to it.
  const asking = state === "asking" && rows.length === 0;
  return (
    <Card
      foot={
        <Pressable
          {...pressTag("find-chapter: add your chapter")}
          accessibilityRole="button"
          accessibilityLabel={START_WORDS.add(add)}
          onPress={flow.addByHand}
          style={({ pressed }) => [
            styles.row,
            styles.add,
            !none && !asking && styles.ruled,
            pressed && styles.rowPressed,
          ]}
        >
          <Symbol name="plus" tint={color.textMuted} />
          <Text style={styles.addWords} numberOfLines={1}>
            {START_WORDS.add(add)}
          </Text>
        </Pressable>
      }
    >
      {state === "failed" ? (
        <View style={styles.failed} accessibilityRole="alert">
          <Text style={[styles.line, styles.words]}>
            {START_WORDS.searchFailed}
          </Text>
          <LinkWords
            label={START_WORDS.tryAgain}
            track="find-chapter: search again"
            onPress={flow.askAgain}
          />
        </View>
      ) : null}
      {none ? (
        // An answer to what was typed before says nothing about this: it holds
        // its place unseen until this is answered.
        <Text
          testID="find-nothing"
          style={[styles.line, styles.none, behind && styles.unanswered]}
          accessibilityElementsHidden={behind}
          importantForAccessibility={behind ? "no-hide-descendants" : "auto"}
        >
          {START_WORDS.noMatch}
        </Text>
      ) : null}
      {asking ? (
        <Skeleton label={START_WORDS.searching}>
          <View style={styles.none}>
            <SkeletonWords size="label" width="long" />
          </View>
        </Skeleton>
      ) : null}
      <View
        testID="find-results"
        accessibilityState={{ busy: behind }}
        style={behind && styles.behind}
      >
        {rows.map((chapter, index) => (
          <View key={chapter.id} style={index > 0 && styles.ruled}>
            <Found chapter={chapter} onPress={() => flow.pick(chapter)} />
          </View>
        ))}
      </View>
    </Card>
  );
}

/** A chapter to set up, or one that is on Frapp already. */
function Found({
  chapter: { name, detail, onFrapp },
  onPress,
}: {
  chapter: FoundChapter;
  onPress: () => void;
}) {
  const status = onFrapp ? START_WORDS.onFrapp : START_WORDS.notOnFrapp;
  return (
    <CardRow
      track={
        onFrapp
          ? "find-chapter: chapter on Frapp"
          : "find-chapter: start chapter"
      }
      label={[name, detail, status].filter(Boolean).join(", ")}
      onPress={onPress}
    >
      <RowWords title={name} detail={detail} status={status} />
      {onFrapp ? (
        <Opens />
      ) : (
        <View style={styles.pill}>
          <Text style={styles.pillWords}>{START_WORDS.setUp}</Text>
        </View>
      )}
    </CardRow>
  );
}

/** How many it found, once an answer is in. */
function countOf(results: FindResults | null): string | null {
  if (results?.state !== "answered" || results.behind) return null;
  return results.rows.length > 0
    ? START_WORDS.foundCount(results.rows.length)
    : START_WORDS.noMatch;
}

/** Tells a screen reader, which stays in the field, what came up over it. */
function useSaidAloud(says: string | null) {
  const { screenReader } = useUi();
  useEffect(() => {
    if (screenReader && says) AccessibilityInfo.announceForAccessibility(says);
  }, [screenReader, says]);
}

/** The invites sent to this account's own address. */
export function Invites({ flow }: { flow: FindFlow }) {
  return (
    <Card>
      {flow.invites.map(({ token, chapter_name: name, invited_by }, index) => {
        const from = START_WORDS.inviteFrom(invited_by ?? null);
        return (
          <View key={token} style={index > 0 && styles.ruled}>
            <CardRow
              track="find-chapter: open an invite"
              label={`${name}, ${from}`}
              onPress={() => flow.openInvite(token)}
            >
              <RowWords title={name} detail={from} />
              <Opens />
            </CardRow>
          </View>
        );
      })}
    </Card>
  );
}

/**
 * Signed in with an address Apple made up (#5775): a chapter that has them by
 * their own can't find them, so the way to come in as themselves is beside it.
 */
export function RelayCard({ leaving }: { leaving: Leaving }) {
  return (
    <Card>
      <View style={styles.relay}>
        <Text style={styles.title}>{START_WORDS.relay}</Text>
        <LinkWords
          label={START_WORDS.otherSignIn}
          busy={leaving.busy}
          onPress={leaving.out}
        />
      </View>
    </Card>
  );
}

const LINK_REACH = touchReach(text("label").lineHeight as number);

/** Words that are pressed, in a card. */
function LinkWords({
  label,
  track,
  busy = false,
  onPress,
}: {
  label: string;
  track?: string;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track ?? label, pressState(false, busy))}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      hitSlop={LINK_REACH}
      onPress={onPress}
    >
      {({ pressed }) => (
        <Text style={[styles.link, pressed && styles.linkPressed]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexShrink: 1,
    overflow: "hidden",
    borderRadius: radius.bubble,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.raised,
    ...elevation("float"),
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowLarge,
    paddingVertical: space[2.5],
    paddingHorizontal: space[3.5],
  },
  rowPressed: { backgroundColor: color.held },
  ruled: { borderTopWidth: 1, borderTopColor: color.line },
  words: { flex: 1, minWidth: 0 },
  title: { ...text("body", "semibold"), color: color.text },
  detail: { ...text("meta"), color: color.textMuted },
  status: { ...text("meta"), color: color.textFaint },
  pill: {
    paddingVertical: space[1.5],
    paddingHorizontal: space[3.5],
    borderRadius: radius.full,
    backgroundColor: color.mainButton,
  },
  pillWords: { ...text("meta", "bold"), color: color.onMainButton },
  add: { minHeight: size.composer },
  addWords: { ...text("body", "medium"), flex: 1, color: color.text },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[3.5],
  },
  line: { ...text("label"), color: color.textMuted },
  none: { paddingTop: space[3], paddingHorizontal: space[3.5] },
  behind: { opacity: opacity.inFlight },
  unanswered: { opacity: opacity.hidden },
  relay: { gap: space[2], padding: space[3.5] },
  link: {
    ...text("label", "semibold"),
    color: color.text,
    textDecorationLine: "underline",
  },
  linkPressed: { color: color.textMuted },
});
