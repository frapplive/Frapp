import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  minutesFiledIn,
  useMinutesReadersPicker,
  useMinutesReadersView,
  type MinutesReaderRow,
  type MinutesReadersPicker,
  type MinutesReadersView,
} from "@repo/hooks/minutes-readers";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { MINUTES_READERS_COPY } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { asRoute } from "@/lib/href";
import { paper } from "@repo/theme/paper";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { PaperChip } from "@repo/ui/phone/paper-chip";
import { Beside, type Box, openBeside } from "../ui/beside";
import { Chip } from "../ui/chip";
import { PickerPill } from "../ui/picker";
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
 * Who can read a set of minutes, and where they are filed, under the
 * editor's date line (#7891, step B of #7889): web's `MinutesReadersRows`.
 * Readers is a pill with the lock (the open marker when the folder is open
 * to the whole chapter) and "Actives · 38"; it opens its list beside
 * itself (Paul, 2026-12-11: a short pick opens beside, not in a sheet).
 * Filed in names the folder: read only on a draft, which is filed as it
 * posts; once posted it opens Move for whoever may move them.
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
  const draft = meeting.status !== "posted";
  // Two columns, so both pills start at one line whatever their names.
  return (
    <View style={styles.properties}>
      <View style={styles.columns}>
        <View style={styles.names}>
          <View style={styles.nameCell}>
            <Text style={styles.propertyName}>{C.readers}</Text>
          </View>
          <View style={styles.nameCell}>
            <Text style={styles.propertyName}>{C.filedIn}</Text>
          </View>
        </View>
        <View style={styles.values}>
          <ReadersPill picker={picker} />
          <FiledIn picker={picker} draft={draft} />
        </View>
      </View>
      {draft ? <Text style={styles.filedLine}>{C.filedInDraft}</Text> : null}
    </View>
  );
}

/** The Readers pill and the list it opens beside itself. */
function ReadersPill({ picker }: { picker: MinutesReadersPicker }) {
  const pill = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const view = picker.view;
  const shown =
    picker.status === "ready" && view
      ? view.pill
      : picker.status === "error"
        ? C.cantLoad
        : null;
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          size="small"
          label={C.readers}
          shown={shown}
          placeholder={C.loading}
          warn={picker.status === "error"}
          held={at !== null}
          lead={view ? <AudienceMark open={view.open} /> : null}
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

/**
 * Filed in: the folder's name. A draft's is read only, with why under it;
 * posted minutes open Move for whoever may move them.
 */
function FiledIn({
  picker,
  draft,
}: {
  picker: MinutesReadersPicker;
  draft: boolean;
}) {
  const [moving, setMoving] = useState(false);
  const view = picker.view;
  if (!view) {
    return (
      <PickerPill
        size="small"
        label={C.filedIn}
        shown={null}
        placeholder={C.loading}
        disabled
        onPress={() => undefined}
      />
    );
  }
  const name = minutesFiledIn(view);
  const lead = <Symbol name="folder" size="small" tint={color.textMuted} />;
  if (draft || !picker.canMove || !picker.row || !picker.resources) {
    return <Chip label={name} lead={lead} />;
  }
  return (
    <>
      <PickerPill
        size="small"
        label={C.filedIn}
        shown={name}
        lead={lead}
        held={moving}
        onPress={() => setMoving(true)}
      />
      <MoveResourceSheet
        files={moving ? [picker.row] : []}
        data={picker.resources}
        onClose={() => setMoving(false)}
      />
    </>
  );
}

/**
 * The minutes' lock chip (#7891): who can read them, by name ("Actives and
 * Exec board"), on posted minutes and beside a draft's Draft chip, so a
 * secretary sees who will read a draft before posting it. A press says it
 * in full beside the chip: "38 can read: Actives, President, + New
 * members". It changes nothing, so it reads the readers alone, never the
 * library.
 */
export function MinutesReadersChip({
  meeting,
}: {
  meeting: Pick<MeetingMinutes, "id">;
}) {
  const view = useMinutesReadersView(meeting.id);
  if (!view || view === "coming") return null;
  return <ReadersChip view={view} />;
}

/** The same on the event's ticket, which holds its place until it is read. */
export function MinutesReadersOnTicket({ view }: { view: MinutesReadersView }) {
  return <ReadersChip view={view} onTicket />;
}

function ReadersChip({
  view,
  onTicket = false,
}: {
  view: MinutesReadersView;
  onTicket?: boolean;
}) {
  const anchor = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const open = () => openBeside(anchor.current, setAt);
  return (
    <>
      <View ref={anchor} collapsable={false} style={styles.anchor}>
        {onTicket ? (
          <Pressable
            {...pressTag("minutes-readers: on ticket")}
            accessibilityRole="button"
            accessibilityLabel={view.name}
            accessibilityState={{ expanded: at !== null }}
            hitSlop={PILL_REACH}
            onPress={open}
            style={({ pressed }) => pressed && styles.pillHeld}
          >
            <PaperChip
              size="small"
              on="ticket"
              word={view.name}
              lead={<AudienceMark open={view.open} tint={paper.inkLight} />}
            />
          </Pressable>
        ) : (
          <Chip
            label={view.name}
            lead={<AudienceMark open={view.open} />}
            onPress={open}
            pressed={at !== null}
          />
        )}
      </View>
      <Beside
        at={at}
        label={C.readers}
        onClose={() => setAt(null)}
        style={styles.bubble}
      >
        <Text style={styles.line}>{view.line}</Text>
      </Beside>
    </>
  );
}

/** A small pill is shorter than a finger. */
const PILL_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  pillHeld: { opacity: opacity.pressed },
  properties: { gap: space[1.5], paddingTop: space[2] },
  columns: { flexDirection: "row", gap: space[3] },
  names: { gap: space[2] },
  values: { flex: 1, gap: space[2] },
  // Each name stands as tall as the pill beside it.
  nameCell: { height: size.controlSmall, justifyContent: "center" },
  propertyName: { ...text("meta"), color: color.textMuted },
  anchor: { alignSelf: "flex-start" },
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
  filedLine: { ...text("meta"), color: color.textFaint },
  line: {
    ...text("label"),
    color: color.text,
    paddingHorizontal: space[2],
    paddingVertical: space[1],
  },
});
