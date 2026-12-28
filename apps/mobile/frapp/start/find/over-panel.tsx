import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import type {
  FindFlow,
  FindResults,
  FoundChapter,
} from "@repo/hooks/use-find-flow";
import type { FindSchools, FoundSchool } from "@repo/hooks/use-typed-school";
import { START_WORDS } from "@repo/validation";
import { color, opacity, space, text } from "@repo/theme/phone";
import { useUi } from "@repo/ui/phone/around";
import {
  FindAdd,
  FindCard,
  FindPill,
  FindRow,
  FindWords,
  Opens,
} from "@repo/ui/phone/find-card";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Skeleton, SkeletonWords } from "@repo/ui/phone/skeleton";
import type { Leaving } from "../leaving";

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
    <FindCard>
      <View testID="find-schools" accessibilityState={{ busy: behind }}>
        {rows.map((school, index) => (
          <FindRow
            key={school.id}
            track="find-chapter: pick a school"
            label={[school.name, school.short].filter(Boolean).join(", ")}
            ruled={index > 0}
            onPress={() => onPick(school)}
          >
            <FindWords title={school.name} detail={school.short} />
          </FindRow>
        ))}
      </View>
    </FindCard>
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
    <FindCard
      foot={
        <FindAdd
          track="find-chapter: add your chapter"
          label={START_WORDS.add(add)}
          ruled={!none && !asking}
          onPress={flow.addByHand}
        />
      }
    >
      {state === "failed" ? (
        <View style={styles.failed} accessibilityRole="alert">
          <Text style={[styles.line, styles.words]}>
            {START_WORDS.searchFailed}
          </Text>
          <LinkButton
            tone="words"
            underlined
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
      <View testID="find-results" accessibilityState={{ busy: behind }}>
        {rows.map((chapter, index) => (
          <Found
            key={chapter.id}
            chapter={chapter}
            ruled={index > 0}
            onPress={() => flow.pick(chapter)}
          />
        ))}
      </View>
    </FindCard>
  );
}

/** A chapter to set up, or one that is on Frapp already. */
function Found({
  chapter: { name, detail, onFrapp },
  ...row
}: {
  chapter: FoundChapter;
  ruled: boolean;
  onPress: () => void;
}) {
  const status = onFrapp ? START_WORDS.onFrapp : START_WORDS.notOnFrapp;
  return (
    <FindRow
      {...row}
      track={
        onFrapp
          ? "find-chapter: chapter on Frapp"
          : "find-chapter: start chapter"
      }
      label={[name, detail, status].filter(Boolean).join(", ")}
    >
      <FindWords title={name} detail={detail} status={status} />
      {onFrapp ? <Opens /> : <FindPill label={START_WORDS.setUp} />}
    </FindRow>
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
    <FindCard>
      {flow.invites.map(({ id, name, from, open }, index) => (
        <FindRow
          key={id}
          track="find-chapter: open an invite"
          label={`${name}, ${from}`}
          ruled={index > 0}
          onPress={open}
        >
          <FindWords title={name} detail={from} />
          <Opens />
        </FindRow>
      ))}
    </FindCard>
  );
}

/**
 * Signed in with an address Apple made up (#5775): a chapter that has them by
 * their own can't find them, so the way to come in as themselves is beside it.
 */
export function RelayCard({ leaving }: { leaving: Leaving }) {
  return (
    <FindCard>
      <View style={styles.relay}>
        <Text style={styles.title}>{START_WORDS.relay}</Text>
        <LinkButton
          tone="words"
          underlined
          label={START_WORDS.otherSignIn}
          pending={leaving.busy}
          onPress={leaving.out}
        />
      </View>
    </FindCard>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1, minWidth: 0 },
  title: { ...text("body", "semibold"), color: color.text },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[3.5],
  },
  line: { ...text("label"), color: color.textMuted },
  none: { paddingTop: space[3], paddingHorizontal: space[3.5] },
  unanswered: { opacity: opacity.hidden },
  relay: { gap: space[2], padding: space[3.5] },
});
