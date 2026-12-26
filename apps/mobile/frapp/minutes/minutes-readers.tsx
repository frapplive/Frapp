import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  minutesFiledIn,
  useMinutesReadersPicker,
  useMinutesReadersView,
  type MinutesReaderRow,
  type MinutesReadersPicker,
} from "@repo/hooks/minutes-readers";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { MINUTES_READERS_COPY } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { asRoute } from "@/lib/href";
import { paper } from "@repo/theme/paper";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { PaperChip } from "@repo/ui/phone/paper-chip";
import { Beside, type Box, openBeside } from "../ui/beside";
import { AtInset } from "../ui/edge";
import { pressTag } from "../ui/press-name";
import { LinkButton } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { touchReach } from "../ui/touch";
import { resourceAccessPath } from "../shell/places";
import { AudienceMark } from "../resources/resource-rows";
import { MoveResourceSheet } from "../resources/resource-move";

const C = MINUTES_READERS_COPY;

type Meeting = Pick<MeetingMinutes, "id" | "status">;

/**
 * On the ticket of minutes being written (#7891): who can read them, and
 * where posted ones are filed, a pill each. Readers opens its list beside
 * itself (Paul, 2026-12-11: a short pick opens beside, not in a sheet).
 * Filed in is there only for whoever may move them, since a draft is filed
 * as it posts. Web's `MinutesProperties`
 * (`apps/web/frapp/minutes/minutes-readers.tsx`).
 *
 * What it says and what a tick does is `useMinutesReadersPicker`
 * (`@repo/hooks/minutes-readers`), which web reads too. `saveReaders` is
 * the draft editor's own save; left out, posted minutes change their
 * Documents row.
 */
export function MinutesProperties({
  meeting,
  saveReaders,
}: {
  meeting: Meeting;
  saveReaders?: (list: string[] | null) => Promise<boolean>;
}) {
  const picker = useMinutesReadersPicker(meeting, saveReaders);
  return (
    <View style={styles.properties}>
      <ReadersPill picker={picker} />
      <FiledIn picker={picker} />
    </View>
  );
}

/** A pill on the ticket that opens a pick. */
function TicketPill({
  track,
  label,
  word,
  lead,
  held,
  onPress,
}: {
  track: string;
  label: string;
  word: string;
  lead?: ReactNode;
  held: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${word}`}
      accessibilityState={{ expanded: held }}
      hitSlop={PILL_REACH}
      onPress={onPress}
      style={({ pressed }) => (pressed || held) && styles.pillHeld}
    >
      <PaperChip
        size="small"
        on="ticket"
        word={word}
        lead={lead}
        end={<Symbol name="expand" size="small" tint={paper.inkLight} />}
      />
    </Pressable>
  );
}

/** The Readers pill and the list it opens beside itself. */
function ReadersPill({ picker }: { picker: MinutesReadersPicker }) {
  const pill = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const { view, status } = picker;
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <TicketPill
          track="minutes-readers: readers"
          label={C.readers}
          word={view?.name ?? (status === "error" ? C.cantLoad : C.loading)}
          lead={
            view ? (
              <AudienceMark open={view.open} tint={paper.inkLight} />
            ) : undefined
          }
          held={at !== null}
          onPress={() => openBeside(pill.current, setAt)}
        />
      </View>
      <Beside
        at={at}
        label={C.heading}
        onClose={() => setAt(null)}
        style={styles.bubble}
      >
        <ReadersList picker={picker} onClose={() => setAt(null)} />
      </Beside>
    </>
  );
}

/** The list under the pill: the heading, a row a group, the folder's list. */
function ReadersList({
  picker,
  onClose,
}: {
  picker: MinutesReadersPicker;
  onClose: () => void;
}) {
  const router = useRouter();
  const view = picker.view;
  if (picker.status === "error" || (!view && picker.error)) {
    return (
      <ErrorCard
        title={C.cantLoad}
        error={picker.error}
        retryLabel={C.retry}
        onRetry={picker.retry}
      />
    );
  }
  if (!view) {
    return (
      <Skeleton label={C.loading}>
        <View style={styles.loading}>
          <SkeletonLine width="long" />
          <SkeletonLine width="medium" size="meta" />
        </View>
      </Skeleton>
    );
  }
  const tick = async (row: MinutesReaderRow) => {
    if (!row.tickable || !picker.canChange || picker.saving) return;
    selectionHaptic();
    const failure = await picker.toggle(row.entry);
    if (failure)
      errorToast({ line: failure, track: "minutes-readers: failure" });
  };
  const folder = view.folder;
  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.heading} accessibilityRole="header">
          {C.heading}
        </Text>
        <Text style={styles.headingLine}>
          {picker.canChange ? C.headingLine : C.headingLineReadOnly}
        </Text>
      </View>
      {view.rows.map((row) => (
        <ReaderRow
          key={row.entry}
          row={row}
          changes={picker.canChange && row.tickable}
          busy={picker.saving}
          onPress={() => void tick(row)}
        />
      ))}
      <View style={styles.folderRow}>
        <Text style={styles.folderLine}>{view.folderLine}</Text>
        {picker.canEditFolder && folder ? (
          <LinkButton
            label={C.editFolder}
            onPress={() => {
              onClose();
              router.push(asRoute(resourceAccessPath(folder.id)));
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

/**
 * One group: its tick, name and count, and the line under it. A row the
 * folder sets (on the folder's list, kept for a rank) is ticked and can't
 * be changed here; a group the meeting doesn't invite is greyed.
 */
function ReaderRow({
  row,
  changes,
  busy,
  onPress,
}: {
  row: MinutesReaderRow;
  /** A press ticks or unticks it for these minutes. */
  changes: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const greyed = row.kind === "notInvited";
  const count = row.count.toLocaleString("en-US");
  const spoken = [row.label, count, row.detail].filter(Boolean).join(", ");
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={spoken}
      accessibilityState={{ checked: row.ticked, disabled: !changes }}
      disabled={!changes || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        greyed && styles.greyed,
        pressed && styles.rowHeld,
      ]}
    >
      <View
        style={[
          styles.box,
          row.ticked ? styles.boxTicked : styles.boxEmpty,
          row.ticked && !changes && styles.boxFixed,
        ]}
      >
        {row.ticked ? (
          <Symbol
            name="check"
            size="small"
            tint={changes ? color.onMainButton : color.textMuted}
          />
        ) : null}
      </View>
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.label}>
          {row.label}
        </Text>
        {row.detail ? (
          <Text numberOfLines={1} style={styles.detail}>
            {row.detail}
          </Text>
        ) : null}
      </View>
      <Text style={styles.count}>{count}</Text>
    </Pressable>
  );
}

/** Where posted minutes are filed, for whoever may move them. */
function FiledIn({ picker }: { picker: MinutesReadersPicker }) {
  const [moving, setMoving] = useState(false);
  const { view, canMove, row, resources } = picker;
  if (!view || !canMove || !row || !resources) return null;
  return (
    <>
      <TicketPill
        track="minutes-readers: filed in"
        label={C.filedIn}
        word={minutesFiledIn(view)}
        lead={<Symbol name="folder" size="small" tint={paper.inkLight} />}
        held={moving}
        onPress={() => setMoving(true)}
      />
      <MoveResourceSheet
        files={moving ? [row] : []}
        data={resources}
        onClose={() => setMoving(false)}
      />
    </>
  );
}

/**
 * The line posted minutes end with (#7891): who wrote them, and who can read
 * them. A press says who in full beside it: "38 can read: Actives,
 * President, + New members". It changes nothing, so it reads the readers
 * alone, never the library.
 */
export function MinutesFoot({
  meeting,
  writtenBy,
}: {
  meeting: Pick<MeetingMinutes, "id" | "status">;
  writtenBy: string | null;
}) {
  // A chat only chapter's own draft reads here too, and nobody else reads it.
  const read = useMinutesReadersView(meeting.id, {
    enabled: meeting.status === "posted",
  });
  const view = read === "coming" ? null : read;
  const line = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const words = [writtenBy, view?.sentence].filter(Boolean).join(" ");
  if (!words) return null;
  return (
    <AtInset>
      <Pressable
        ref={line}
        {...pressTag("minutes-readers: foot")}
        accessibilityRole={view ? "button" : undefined}
        accessibilityLabel={words}
        accessibilityState={view ? { expanded: at !== null } : undefined}
        disabled={!view}
        onPress={() => openBeside(line.current, setAt)}
        style={({ pressed }) => [
          styles.foot,
          (pressed || at !== null) && styles.pillHeld,
        ]}
      >
        <Text style={styles.footWords}>{words}</Text>
      </Pressable>
      <Beside
        at={at}
        label={C.readers}
        onClose={() => setAt(null)}
        style={styles.bubble}
      >
        <Text style={styles.line}>{view?.line}</Text>
      </Beside>
    </AtInset>
  );
}

/** A small pill is shorter than a finger. */
const PILL_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  pillHeld: { opacity: opacity.pressed },
  properties: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  foot: { minHeight: size.touch, justifyContent: "center" },
  footWords: { ...text("label"), color: color.textMuted },
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  bubble: { minWidth: size.menu },
  loading: { gap: space[2], padding: space[2] },
  head: {
    gap: space[0.5],
    paddingHorizontal: space[2],
    paddingTop: space[1],
    paddingBottom: space[2],
  },
  heading: { ...text("label", "semibold"), color: color.text },
  headingLine: { ...text("meta"), color: color.textMuted },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
    paddingHorizontal: space[2],
    borderRadius: radius.group,
  },
  rowHeld: { backgroundColor: color.fillHover },
  greyed: { opacity: opacity.disabled },
  box: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.mark,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  boxEmpty: { borderColor: color.controlMark },
  boxTicked: {
    borderColor: color.mainButton,
    backgroundColor: color.mainButton,
  },
  boxFixed: {
    borderColor: color.lineStrong,
    backgroundColor: color.fillActive,
  },
  words: { flexGrow: 1, flexShrink: 1 },
  label: { ...text("body", "medium"), color: color.text },
  detail: { ...text("meta"), color: color.textMuted },
  count: { ...text("meta", "semibold"), color: color.textMuted },
  folderRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: space[2],
    paddingTop: space[2],
    paddingBottom: space[1],
    marginTop: space[1],
    borderTopWidth: 1,
    borderTopColor: color.line,
  },
  folderLine: { flexShrink: 1, ...text("meta"), color: color.textMuted },
  line: {
    ...text("label"),
    color: color.text,
    paddingHorizontal: space[2],
    paddingVertical: space[1],
  },
});
