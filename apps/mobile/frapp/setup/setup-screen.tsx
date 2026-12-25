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
  HOME_PATH,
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
import { useInFront } from "../ui/in-front";
import { ProgressParts } from "../ui/progress";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { useHideSetupEntry } from "./setup-row";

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
 * Set up your chapter (#6563, as drawn 12-21), pushed from its row atop
 * Chat: how far along the chapter is, and a line for each thing this officer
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
    if (gone) router.dismissTo(HOME_PATH);
  }, [gone, router]);
  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          onLead={() => router.back()}
          thing={setup.title}
          more={[hide]}
        />
      }
    >
      <CouncilNotice />
      <View style={styles.page}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.title}>
            {setup.title}
          </Text>
          {setup.list ? (
            <>
              <Text style={styles.progress}>{setup.list.progress}</Text>
              <ProgressParts done={setup.list.done} total={setup.list.total} />
            </>
          ) : null}
        </View>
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
      trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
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
  title: { ...text("display"), color: color.text },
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
