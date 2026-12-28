import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  settingsPageById,
  useSetupChecklist,
  type SetupRow,
} from "@repo/hooks";
import { SETUP_CHECKLIST_WORDS, type SetupLineKey } from "@repo/validation";
import {
  DIRECTORY_INVITE_PATH,
  TABS,
  newEventPath,
  PLACE_PATHS,
  resourceUploadPath,
  settingsPageRoute,
  SHELL_PATHS,
} from "../shell/places";
import { CouncilNotice } from "../council/council-notice";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { useInFront } from "@repo/ui/phone/in-front";
import { ProgressSteps } from "@repo/ui/phone/progress";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { useHideSetupEntry } from "../chapter/first-steps";

/** The real screen each line's work is done on. */
const OPENS: Readonly<Record<SetupLineKey, string>> = {
  members: DIRECTORY_INVITE_PATH,
  roles: settingsPageRoute(settingsPageById("roles")),
  event: newEventPath(),
  document: resourceUploadPath(null),
  "council-chapters": SHELL_PATHS.councilChapters,
  "council-officers": DIRECTORY_INVITE_PATH,
  "council-season": SHELL_PATHS.councilRecruitment,
  "council-form": SHELL_PATHS.councilForm,
  "council-school": PLACE_PATHS.directory,
};

/**
 * Set up your chapter (#6563, as drawn 12-21), pushed from its note atop
 * the Chapter tab: how far along the chapter is, and a line for each thing this officer
 * can do. Nothing is set up here: a line opens the screen that does it, and
 * ticks from the chapter's own data on the way back.
 */
export function SetupScreen() {
  const router = useRouter();
  const setup = useSetupChecklist({ inFront: useInFront() });
  const hide = useHideSetupEntry();
  // Hidden just now, or a link into a chapter it was never for.
  const gone = setup.offered === false;
  useEffect(() => {
    if (gone) router.dismissTo(TABS.chapter.path);
  }, [gone, router]);
  return (
    <Screen
      bar={{ onBack: () => router.back() }}
      refreshable
      header={<Header title={setup.title} more={[hide]} />}
    >
      <CouncilNotice />
      <View style={styles.page}>
        {setup.list ? (
          <View style={styles.head}>
            <Text style={styles.progress}>{setup.list.progress}</Text>
            <ProgressSteps done={setup.list.done} total={setup.list.total} />
          </View>
        ) : null}
        {setup.list ? (
          <Group>
            {setup.list.rows.map((row) => (
              <SetupLine key={row.key} row={row} />
            ))}
          </Group>
        ) : setup.failed ? (
          <ErrorCard
            title={SETUP_CHECKLIST_WORDS.failed}
            onRetry={setup.retry}
            retrying={setup.retrying}
          />
        ) : (
          <Skeleton label={setup.title}>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </Skeleton>
        )}
      </View>
    </Screen>
  );
}

function SetupLine({ row }: { row: SetupRow }) {
  const open = useShellNav();
  const words = SETUP_CHECKLIST_WORDS;
  return (
    <Row
      track={`Setup ${row.key}`}
      lead={<LineMark done={row.done} />}
      emphasis={row.done ? "read" : "normal"}
      title={row.title}
      meta={row.meta}
      label={[
        row.title,
        row.done ? words.lineDone : words.lineNotDone,
        row.meta,
      ].join(", ")}
      trailing={<RowArrow />}
      onOpen={() => open(OPENS[row.key])}
    />
  );
}

/** An empty ring, or a green one with a tick. */
function LineMark({ done }: { done: boolean }) {
  return (
    <View style={[styles.mark, done && styles.markDone]}>
      {done ? <Symbol name="check" size="small" tint={color.ground} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  head: { paddingHorizontal: size.screenInset, gap: space[1] },
  progress: {
    ...text("meta"),
    color: color.textMuted,
    marginBottom: space[2],
  },
  mark: {
    width: size.faceSmall,
    height: size.faceSmall,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.controlMark,
  },
  markDone: { borderColor: color.ok, backgroundColor: color.ok },
});
