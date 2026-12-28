import type { ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import {
  useRushCompare,
  useRushDuplicate,
  type RushCompareProps,
} from "@repo/hooks/rush-duplicate";
import { useMemberDisplayNames } from "@repo/hooks";
import { memberFace } from "@repo/hooks/member-face";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import type { RushProspectBodyProps } from "@repo/hooks/rush-prospect-pane";
import { prospectPath } from "../shell/places";
import { color, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { CompareTable } from "@repo/ui/phone/compare-table";
import { Sheet } from "@repo/ui/phone/sheet";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { failed } from "./failed";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";

/**
 * "Possible duplicate" on a prospect's page (#5985), web's
 * `apps/web/frapp/recruitment/duplicate.tsx` on the phone: someone added by
 * hand and a sign-up of the same name, on both of their screens, with
 * Compare for a role that adds prospects.
 */
export function DuplicateCard({
  stages,
  ...props
}: Omit<RushProspectBodyProps, "viewerName">) {
  const duplicate = useRushDuplicate(props);
  if (!duplicate) return null;
  const { lead, note, canCompare, compare } = duplicate;
  return (
    <>
      <TaskStack>
        <PressedTask
          track="Prospect: possible duplicate"
          symbol="possibleDuplicate"
          title={lead}
          line={note}
          take={
            canCompare
              ? {
                  word: WORDS.compare,
                  label: `${WORDS.compare}, ${lead}`,
                  track: "Prospect: compare",
                  unmet: null,
                  pending: false,
                  onPress: compare,
                }
              : null
          }
          onOpen={canCompare ? compare : undefined}
        />
      </TaskStack>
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
  const faces = useMemberDisplayNames();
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
        words={WORDS}
        faceOf={({ id, name }) => memberFace(faces, id, name)}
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
