import type { ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import {
  useRushCompare,
  useRushDuplicate,
  type RushCompareProps,
} from "@repo/hooks/rush-duplicate";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import type { RushProspectThreadProps } from "@repo/hooks/rush-prospect-pane";
import { prospectPath } from "../shell/places";
import { color, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Sheet } from "../ui/sheet";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { CompareTable } from "./compare-table";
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
      <CompareTable
        heads={[
          { name: pair.form.display_name, line: compare.heads.form },
          { name: pair.added.display_name, line: compare.heads.added },
        ]}
        rows={compare.rows.map((row) => ({
          key: row.key,
          label: row.label,
          cells: [row.form, row.added],
        }))}
      />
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
      // Nothing to answer until there is something to compare.
      options={
        compare.rows === null ? undefined : (
          <>
            <Text style={styles.line}>{WORDS.mergeLine}</Text>
            <Button
              label={WORDS.differentPeople}
              pending={compare.different.pending}
              onPress={compare.different.run}
            />
          </>
        )
      }
    >
      {body}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // A row of its own over the two answers, so it is read however far the
  // rows are scrolled.
  line: {
    ...text("meta"),
    width: "100%",
    color: color.textMuted,
    textAlign: "center",
  },
});
