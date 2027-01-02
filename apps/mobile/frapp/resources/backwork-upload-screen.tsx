import { Fragment, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  BACKWORK_UPLOAD_WORDS as W,
  RESOURCES_WORDS,
  type BackworkCourseFields,
  type BackworkPill,
} from "@repo/hooks";
import type { BackworkBatch } from "@repo/hooks/backwork-batch";
import { fileKind } from "@repo/hooks/document-library";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { AddButton } from "@repo/ui/phone/add-button";
import { Button } from "@repo/ui/phone/button";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { FoldLine } from "@repo/ui/phone/fold-line";
import { Group } from "@repo/ui/phone/group";
import { IconButton } from "@repo/ui/phone/icon-button";
import { MoreMenu } from "@repo/ui/phone/menu";
import { ProgressBar } from "@repo/ui/phone/progress";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";
import { CONTROL_WORDS } from "@repo/validation";
import type { PhoneFile } from "@/lib/backwork/device";
import {
  pickBackworkFiles,
  pickBackworkPhotos,
  type BackworkPick,
} from "@/lib/backwork/pick";
import { asRoute } from "@/lib/href";
import { canPickFiles } from "@/lib/more/document-upload";
import { useMeetGate } from "../ask/meet-sheet";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { backworkUploadFilePath } from "../shell/places";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import {
  BackworkUploadGate,
  DetailPill,
  UploadLoading,
  removal,
  rowPill,
  useUpload,
  type Upload,
  type UploadRow,
} from "./backwork-upload";
import { FileLead } from "./resource-rows";

/** A section longer than this shows its first few. */
const FOLDS_PAST = 8;
const SHOWN_FOLDED = 4;

/**
 * Add to Backwork on the phone (`spec/behavior/backwork.md` § Sorting an
 * upload): what every file shares in one place, the files that need a person,
 * and the rest by kind. Web's page, one column of it; a file opens over it.
 */
export function BackworkUploadScreen({
  course,
}: {
  /** The class it was opened from, filled in for what is added. */
  course: BackworkCourseFields | null;
}) {
  return (
    <BackworkUploadGate>
      {(whose) => (
        // An upload never carries over to another chapter or account.
        <Workspace
          key={`${whose.userId}:${whose.chapterId}`}
          whose={whose}
          course={course}
        />
      )}
    </BackworkUploadGate>
  );
}

function Workspace({
  whose,
  course,
}: {
  whose: Parameters<typeof useUpload>[0];
  course: BackworkCourseFields | null;
}) {
  const { batch, setOnScreen, upload } = useUpload(whose);
  const { hold } = usePaidWriteHold();
  useEffect(() => {
    setOnScreen(true);
    return () => setOnScreen(false);
  }, [setOnScreen]);

  const add = (pick: () => Promise<BackworkPick>) => async () => {
    const { files, turnedAway, failed } = await pick();
    if (failed) errorToast({ line: failed, track: "backwork-upload: pick" });
    batch.add(files, course, turnedAway);
  };
  const ways = [
    ...(canPickFiles()
      ? [
          {
            label: W.addFiles,
            track: "Add backwork files",
            icon: "document" as const,
            onSelect: add(pickBackworkFiles),
          },
        ]
      : []),
    {
      label: W.addPhotos,
      track: "Add backwork photos",
      icon: "photo" as const,
      onSelect: add(pickBackworkPhotos),
    },
  ];

  const { view, drafts } = upload;
  const empty = view.total === 0;
  const [first, second] = ways;
  return (
    <Screen
      bar={
        empty
          ? {
              main: {
                label: first!.label,
                track: first!.track,
                unmet: hold,
                onPress: () => void first!.onSelect(),
              },
              options: second && [
                {
                  label: second.label,
                  track: second.track,
                  symbol: second.icon,
                  unmet: hold,
                  onPress: () => void second.onSelect(),
                },
              ],
            }
          : {
              main: {
                label: W.publish(view.ready.length),
                track: "Publish backwork",
                unmet: hold ?? upload.unmet,
                pending: upload.publishing,
                onPress: upload.publish,
              },
            }
      }
      header={
        <Header
          title={W.title}
          aside={
            empty || hold ? undefined : (
              <AddButton
                label={W.addFiles}
                adds={ways}
                surface="plain"
                size="large"
              />
            )
          }
        />
      }
    >
      <View style={styles.page}>
        {empty && drafts.isPending ? <UploadLoading /> : null}
        {drafts.isError ? (
          <ErrorCard
            title={W.cantLoadDrafts}
            error={drafts.error}
            retrying={drafts.isFetching}
            onRetry={() => void drafts.refetch()}
          />
        ) : null}
        {empty && drafts.data && view.notAdded.length === 0 ? (
          <EmptyLine line={W.nothingYet} />
        ) : null}
        <UploadList upload={upload} batch={batch} />
      </View>
    </Screen>
  );
}

function UploadList({
  upload,
  batch,
}: {
  upload: Upload;
  batch: BackworkBatch<PhoneFile>;
}) {
  const { state, view, selected } = upload;
  const { progress } = state;
  const many = view.groups.length > 1;
  const section = (
    heading: string,
    rows: readonly UploadRow[],
    warn = false,
  ) => (
    <FileSection heading={heading} rows={rows} upload={upload} warn={warn} />
  );
  return (
    <>
      {progress ? (
        <AtInset>
          <View style={styles.progress} accessibilityLiveRegion="polite">
            <View style={styles.fill}>
              <ProgressBar
                share={progress.done / progress.total}
                tone="frapp"
              />
            </View>
            <Text style={styles.quiet}>
              {W.progress(progress.done, progress.total)}
            </Text>
          </View>
        </AtInset>
      ) : null}
      {selected.length > 0 ? (
        <SharedBlock
          title={W.forSelected(selected.length)}
          pills={upload.selectedPills()}
          action={
            <>
              <MoreMenu
                label={CONTROL_WORDS.more}
                size="small"
                entries={[
                  removal(
                    batch,
                    selected.map(({ id }) => id),
                    upload.clearPicked,
                  ),
                ]}
              />
              <IconButton
                symbol="close"
                size="small"
                label={W.clearSelected}
                onPress={upload.clearPicked}
              />
            </>
          }
        />
      ) : null}
      {/* The picked ones' own block stands in for the one over every file. */}
      {many || selected.length > 0 || view.total === 0 ? null : (
        <SharedBlock
          title={W.forAll}
          count={W.files(view.total)}
          pills={upload.shared(view.order)}
        />
      )}
      {upload.canSort ? <SortButton onSort={() => batch.sortAgain()} /> : null}
      {view.check.length > 0 ? section(W.checkThese, view.check, true) : null}
      {view.groups.map((group) => (
        <Fragment key={group.key}>
          {many && group.code ? (
            <SharedBlock
              title={W.forClass(group.code)}
              count={W.files(group.items.length)}
              pills={upload.shared(group.items)}
            />
          ) : null}
          {group.sections.map(({ key, heading, rows }) => (
            <Fragment key={key}>{section(heading, rows)}</Fragment>
          ))}
        </Fragment>
      ))}
      <NotAdded upload={upload} batch={batch} />
    </>
  );
}

function SharedBlock({
  title,
  count,
  pills,
  action,
}: {
  title: string;
  count?: string;
  pills: readonly BackworkPill[];
  action?: ReactNode;
}) {
  return (
    <AtInset>
      <View style={styles.block}>
        <View style={styles.blockTop}>
          <Text style={styles.blockTitle} accessibilityRole="header">
            {title}
          </Text>
          <Text style={[styles.quiet, styles.fill]}>{count}</Text>
          {action}
        </View>
        <View style={styles.pills}>
          {pills.map((pill) => (
            <DetailPill key={pill.detail} pill={pill} />
          ))}
        </View>
      </View>
    </AtInset>
  );
}

/** Where Frapp Intelligence hasn't sorted them: it waits for a yes, or failed. */
function SortButton({ onSort }: { onSort: () => void }) {
  const { ensureConsent, consentSheet } = useMeetGate();
  return (
    <AtInset>
      <Button
        label={W.sort}
        symbol="suggested"
        onPress={async () => {
          if (await ensureConsent()) onSort();
        }}
      />
      {consentSheet}
    </AtInset>
  );
}

function FileSection({
  heading,
  rows,
  upload,
  warn,
}: {
  heading: string;
  rows: readonly UploadRow[];
  upload: Upload;
  warn: boolean;
}) {
  const [all, setAll] = useState(false);
  const ids = rows.map(({ item }) => item.id);
  const long = rows.length > FOLDS_PAST;
  const picking = upload.selected.length > 0;
  return (
    <View style={styles.section}>
      <SectionHeader
        title={heading}
        count={rows.length}
        countTone={warn ? "warn" : undefined}
        action={
          picking ? (
            <View style={styles.selectAll}>
              <Checkbox
                track="Select all"
                wordless
                checked={ids.every((id) => upload.picked.has(id))}
                onCheckedChange={(on) => upload.pick(ids, on)}
              >
                {W.selectAll(heading)}
              </Checkbox>
            </View>
          ) : undefined
        }
      />
      <Group>
        {(long && !all ? rows.slice(0, SHOWN_FOLDED) : rows).map((row) => (
          <FileRow
            key={row.item.id}
            row={row}
            upload={upload}
            picked={upload.picked.has(row.item.id)}
            picking={picking}
          />
        ))}
      </Group>
      {long ? (
        <FoldLine
          label={all ? W.showFewer : W.showMore(rows.length - SHOWN_FOLDED)}
          track="Show more files"
          open={all}
          onPress={() => setAll(!all)}
        />
      ) : null}
    </View>
  );
}

const kindOf = (name: string, contentType: string | null = null) =>
  fileKind({ content_type: contentType, storage_path: name });

function FileRow({
  row,
  upload,
  picked,
  picking,
}: {
  row: UploadRow;
  upload: Upload;
  picked: boolean;
  /** Some file is picked, so a press picks and every row shows its box. */
  picking: boolean;
}) {
  const { item, title } = row;
  const { id, file } = item;
  const open = () => router.push(asRoute(backworkUploadFilePath(id)));
  const pick = () => upload.pick([id], !picked);
  return (
    <Row
      size="base"
      track="Backwork upload file"
      title={title}
      meta={item.refusal ?? undefined}
      lead={
        picking ? undefined : (
          <FileLead kind={kindOf(file.name, file.contentType)} />
        )
      }
      leadControl={
        picking ? (
          <View style={styles.box}>
            <Checkbox
              track="Select file"
              wordless
              checked={picked}
              onCheckedChange={pick}
            >
              {W.select(title)}
            </Checkbox>
          </View>
        ) : undefined
      }
      onOpen={picking ? pick : open}
      onHold={pick}
      spokenActions={[{ label: RESOURCES_WORDS.select, onSelect: pick }]}
      trailing={<RowEnd row={row} upload={upload} onOpen={open} />}
    />
  );
}

/** What the row asks, one thing at a time, or what it says apart. */
function RowEnd({
  row,
  upload,
  onOpen,
}: {
  row: UploadRow;
  upload: Upload;
  onOpen: () => void;
}) {
  const { item, doubts, page, notes, covered } = row;
  const [doubt] = doubts;
  if (doubt) {
    return <DetailPill pill={rowPill(upload, row)(doubt.detail)} />;
  }
  if (page) {
    return (
      <Button
        label={W.check(item.lookAt)}
        track="Check page"
        size="small"
        onPress={onOpen}
      />
    );
  }
  return (
    <View style={styles.end}>
      {notes.length > 0 ? (
        <Text style={styles.quiet} numberOfLines={1}>
          {notes.join(" · ")}
        </Text>
      ) : null}
      {covered === null ? null : (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={item.covering ? W.covering : W.covered(covered)}
        >
          <Symbol name="hide" size="regular" tint={color.textMuted} />
        </View>
      )}
    </View>
  );
}

/** What didn't go in, folded: each with why, and a way to try it again. */
function NotAdded({
  upload,
  batch,
}: {
  upload: Upload;
  batch: BackworkBatch<PhoneFile>;
}) {
  const [open, setOpen] = useState(false);
  const { notAdded } = upload.view;
  if (notAdded.length === 0) return null;
  return (
    <View style={styles.section}>
      <FoldLine
        label={W.notAdded(notAdded.length)}
        track="Files not added"
        open={open}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <Group>
          {notAdded.map(({ id, name, reason, retryable }) => (
            <Row
              key={id}
              size="base"
              title={name}
              meta={reason}
              lead={<FileLead kind={kindOf(name)} />}
              trailing={
                <View style={styles.end}>
                  {retryable ? (
                    <IconButton
                      symbol="retry"
                      size="small"
                      label={`${W.tryAgain}: ${name}`}
                      track="Try file again"
                      onPress={() => batch.retry(id)}
                    />
                  ) : null}
                  <IconButton
                    symbol="close"
                    size="small"
                    label={`${W.remove}: ${name}`}
                    track="Remove file"
                    onPress={() => batch.remove(id)}
                  />
                </View>
              }
            />
          ))}
        </Group>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[5] },
  section: { gap: space[1] },
  fill: { flex: 1 },
  quiet: { ...text("label"), color: color.textMuted },
  progress: { flexDirection: "row", alignItems: "center", gap: space[3] },
  block: {
    gap: space[3],
    padding: space[4],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  blockTop: { flexDirection: "row", alignItems: "center", gap: space[2] },
  blockTitle: { ...text("bodyLarge", "semibold"), color: color.text },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  // Nothing moves as the boxes come: each is as big as the tile it stands
  // for, with the row's own space over and under it, and a heading's takes
  // no more height than the heading.
  box: { width: size.fileTile, paddingVertical: space[1.5] },
  selectAll: { marginVertical: -space[1.5] },
  end: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
