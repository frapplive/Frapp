import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  settingsPageById,
  useSetupChecklist,
  type SetupRow,
} from "@repo/hooks";
import { studyZonesAddress } from "@repo/hooks/points-tools";
import { SETUP_CHECKLIST_WORDS, type SetupLineKey } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  DIRECTORY_INVITE_PATH,
  HOME_PATH,
  newEventPath,
  resourceUploadPath,
  settingsPageRoute,
} from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, size, space, text } from "../theme";
import { Header } from "../ui/header";
import { useInFront } from "../ui/header-marks";
import { ProgressParts } from "../ui/progress";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { useHideSetupEntry } from "./setup-row";

/** The real screen each line's work is done on. */
const OPENS: Readonly<Record<SetupLineKey, string>> = {
  members: DIRECTORY_INVITE_PATH,
  roles: settingsPageRoute(settingsPageById("roles")),
  event: newEventPath(),
  document: resourceUploadPath(null),
  "study-zone": settingsPageRoute(settingsPageById("points-and-hours"), {
    tab: "study",
    view: "study-zones",
  }),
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
              <SetupLine key={row.key} row={row} onBack={setup.retry} />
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

/** `onBack` runs when the browser a line opened over the app is closed. */
function SetupLine({ row, onBack }: { row: SetupRow; onBack: () => void }) {
  const open = useShellNav();
  // The phone lists zones but can't draw one, so the first one is the web's.
  const onWeb = row.key === "study-zone" && !row.done;
  const words = SETUP_CHECKLIST_WORDS;
  const meta = onWeb ? `${row.meta} · ${words.onTheWeb}` : row.meta;
  return (
    <Row
      track={`Setup ${row.key}`}
      lead={<LineMark done={row.done} />}
      emphasis={row.done ? "read" : "normal"}
      title={row.title}
      meta={meta}
      label={[
        row.title,
        row.done ? words.lineDone : words.lineNotDone,
        meta,
      ].join(", ")}
      trailing={
        <Symbol
          name={onWeb ? "browser" : "open"}
          size="small"
          tint={color.textFaint}
        />
      }
      onOpen={() => {
        if (!onWeb) {
          open(OPENS[row.key]);
          return;
        }
        void WebBrowser.openBrowserAsync(
          `${webAppOrigin()}${studyZonesAddress()}`,
        ).then(onBack, () =>
          errorToast({
            line: words.openFailed,
            track: "Open on the web failed",
          }),
        );
      }}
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
