import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  useRushCompare,
  useRushDuplicate,
  type RushCompareCell,
  type RushCompareProps,
} from "@repo/hooks/rush-duplicate";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import type { RushProspectThreadProps } from "@repo/hooks/rush-prospect-pane";
import { prospectPath } from "../shell/places";
import { color, scrollbar, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Sheet } from "../ui/sheet";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { failed } from "./failed";
import { WarnStrip } from "./warn-strip";

/**
 * "Possible duplicate" on top of a prospect's thread (#5985), web's
 * `apps/web/frapp/recruitment/duplicate.tsx` on the phone: someone added by
 * hand and a sign-up of the same name, on both of their screens, with
 * Compare for a role that adds prospects.
 */
export function DuplicateStrip({
  stages,
  ...props
}: Omit<RushProspectThreadProps, "viewerName">) {
  const duplicate = useRushDuplicate(props);
  if (!duplicate) return null;
  return (
    <>
      <WarnStrip
        testID="duplicate-strip"
        symbol="possibleDuplicate"
        lead={duplicate.lead}
        note={duplicate.note}
        action={
          duplicate.canCompare ? (
            <Button
              size="small"
              label={WORDS.compare}
              onPress={duplicate.compare}
            />
          ) : null
        }
      />
      {duplicate.canCompare && duplicate.comparing ? (
        <CompareSheet
          pair={duplicate.pair}
          openId={props.candidate.id}
          stages={stages}
          access={props.access}
          viewerId={props.viewerId}
          today={props.today}
          onClose={duplicate.close}
        />
      ) : null}
    </>
  );
}

/**
 * The two side by side: what each holds, with what merging drops crossed
 * out, then Different people or Merge at the foot (`useRushCompare`).
 */
function CompareSheet(props: RushCompareProps) {
  const router = useRouter();
  const compare = useRushCompare({
    ...props,
    onOpen: (id) => router.replace(prospectPath(id)),
    failed,
  });
  const { pair, onClose } = props;
  const busy = compare.merge.pending || compare.different.pending;

  let body: ReactNode;
  if (compare.error !== null) {
    body = (
      <ErrorCard
        title={WORDS.cantLoadCompare}
        error={compare.error}
        onRetry={compare.retry}
      />
    );
  } else if (compare.rows === null) {
    body = (
      <Skeleton label={WORDS.loadingCompare}>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="none" size="compact" />
      </Skeleton>
    );
  } else {
    body = (
      <>
        <View style={[styles.row, styles.heads]}>
          <View style={styles.label} />
          <Head name={pair.form.display_name} line={compare.heads.form} />
          <Head name={pair.added.display_name} line={compare.heads.added} />
        </View>
        {/* The rows scroll under the two names, which say whose is whose. */}
        <ScrollView
          testID="compare-rows"
          style={styles.rows}
          indicatorStyle={scrollbar.indicatorOnPhone}
        >
          {compare.rows.map((row) => (
            <View key={row.key} style={[styles.row, styles.ruled]}>
              <Text style={[styles.label, styles.labelWords]}>{row.label}</Text>
              <Cell cell={row.form} />
              <Cell cell={row.added} />
            </View>
          ))}
        </ScrollView>
      </>
    );
  }

  return (
    <Sheet
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={WORDS.samePerson}
      changed={false}
      scrolls={false}
      commit={
        compare.rows === null
          ? undefined
          : {
              label: WORDS.merge,
              onPress: compare.merge.run,
              unmet: compare.merge.unmet,
              pending: compare.merge.pending,
            }
      }
      options={
        <>
          <Text style={styles.line}>{WORDS.mergeLine}</Text>
          <Button
            label={WORDS.differentPeople}
            pending={compare.different.pending}
            onPress={compare.different.run}
          />
        </>
      }
    >
      {body}
    </Sheet>
  );
}

/** One prospect at the head of their column: the face, the name, since when. */
function Head({ name, line }: { name: string; line: string }) {
  return (
    <View style={styles.head}>
      <Face size="medium" name={name} />
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      <Text style={styles.since}>{line}</Text>
    </View>
  );
}

function Cell({ cell }: { cell: RushCompareCell }) {
  const faces = useMemberDisplayNames();
  const { text: words, member } = cell;
  return (
    <View style={styles.cell}>
      {member ? (
        <Face
          size="small"
          name={member.name}
          src={faces.avatarFor(member.id)}
          tint={faces.avatarTintFor(member.id)}
        />
      ) : null}
      <View style={styles.cellWords}>
        <Text
          style={[
            styles.value,
            words === null && styles.none,
            !cell.kept && styles.dropped,
          ]}
          accessibilityLabel={
            cell.kept ? undefined : `${words}, ${WORDS.notKept}`
          }
          numberOfLines={3}
        >
          {/* May wrap after an @, so a narrow column never splits a word. */}
          {words?.replaceAll("@", "@\u200b") ?? WORDS.none}
        </Text>
        {cell.more ? (
          <Text style={styles.since}>{WORDS.moreNotes(cell.more)}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[2.5],
  },
  heads: { alignItems: "flex-start", paddingTop: 0 },
  rows: { flexGrow: 0, flexShrink: 1 },
  ruled: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  label: { width: size.timeColumn },
  labelWords: { ...text("meta"), color: color.textMuted },
  head: { flex: 1, minWidth: 0, gap: space[1] },
  name: { ...text("label", "semibold"), color: color.text },
  since: { ...text("meta"), color: color.textMuted },
  cell: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
  },
  cellWords: { flex: 1, minWidth: 0 },
  value: { ...text("label"), color: color.text },
  none: { color: color.textFaint },
  dropped: { color: color.textFaint, textDecorationLine: "line-through" },
  // A row of its own over the two answers, so it is read however far the
  // rows are scrolled.
  line: {
    ...text("meta"),
    width: "100%",
    color: color.textMuted,
    textAlign: "center",
  },
});
