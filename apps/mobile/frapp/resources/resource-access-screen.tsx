import { useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  ACCESS_WORDS,
  RESOURCES_WORDS,
  documentAccessChoices,
  everyoneElseLine,
  folderAudienceCounts,
  foldersInsideCount,
  rowLevels,
  shownLevel,
  useDocumentAccessOptions,
  useResourcesData,
  useRereadFolders,
  useResourceFile,
  useFolderAccessForm,
  useSetDocumentAccess,
  useSetFolderLevels,
  type AccessRow,
  type AccessState,
  type EveryoneElse,
  type ResourceDocumentRow,
  type ResourceFolderRow,
} from "@repo/hooks";
import {
  accessLevelOptions,
  accessRowsOf,
  fileAccessOptions,
  fileLimitLine,
  folderAccessStart,
  useFileAccessForm,
} from "@repo/hooks/resource-access-forms";
import {
  selectChannelAccessOptions,
  type ChannelAccessOption,
} from "@repo/hooks/channel-access";
import { color, size, space, text } from "@repo/theme/phone";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { AtInset } from "@repo/ui/phone/edge";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { RadioGroup, RadioRow } from "@repo/ui/phone/radio";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";

/**
 * What was changed is kept when the screen is left by the swipe or Android's
 * back. Cancel asks, then lets it go, or leaves a save under way going.
 */
function Frame({
  title,
  onClose,
  form,
  children,
}: {
  title: string;
  onClose: () => void;
  /** What its Save and its ways out act on, once there is something to set. */
  form?: {
    pending: boolean;
    unmet?: string | null;
    submit: () => void;
    changed: boolean;
    restored: boolean;
    discard: () => void;
  };
  children: ReactNode;
}) {
  const guard = useUnsavedGuard({
    changed: form ? form.changed && !form.pending : false,
  });
  return (
    <Screen
      bar={{
        onCancel: () =>
          guard.attempt(() => {
            if (!form?.pending) form?.discard();
            onClose();
          }),
        main: form && {
          label: RESOURCES_WORDS.save,
          pending: form.pending,
          unmet: form.unmet,
          onPress: form.submit,
        },
      }}
      header={<Header title={title} picture="keyRack" />}
    >
      <View style={styles.form}>
        {form?.restored ? (
          <AtInset>
            <DraftRestored onDiscard={form.discard} />
          </AtInset>
        ) : null}
        {children}
      </View>
      {guard.dialog}
    </Screen>
  );
}

function Loading({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <Frame title={title} onClose={onClose}>
      <Skeleton label={ACCESS_WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    </Frame>
  );
}

/**
 * Permissions on the phone (3C9, #7301; R4Phones): web's
 * `resources/resource-access.tsx` as a pushed screen, for a folder by its
 * id, or a file's by its id.
 */
export function ResourceAccessScreen({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const data = useResourcesData();
  const folder = data.folderRows?.find((row) => row.id === id);
  // Its own read only for an id that is no folder's.
  const file = useResourceFile(folder ? "" : id, data.index);
  if (data.failed) {
    return (
      <Frame title={ACCESS_WORDS.title} onClose={onClose}>
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
      </Frame>
    );
  }
  if (!data.index || !data.folderRows) {
    return <Loading title={ACCESS_WORDS.title} onClose={onClose} />;
  }
  if (folder && folder.my_level === "manage") {
    return (
      <FolderAccess
        folder={folder}
        inside={foldersInsideCount(folder.name, data.folderRows)}
        onClose={onClose}
      />
    );
  }
  if (file.doc) {
    return (
      <FileAccess
        doc={file.doc}
        driveFollows={data.driveFollows}
        onClose={onClose}
      />
    );
  }
  if (file.failed) {
    return (
      <Frame title={ACCESS_WORDS.title} onClose={onClose}>
        <ErrorCard
          title={ACCESS_WORDS.cantLoad}
          error={file.failed.error}
          retrying={file.failed.retrying}
          onRetry={file.failed.retry}
        />
      </Frame>
    );
  }
  // A folder just made (New folder opens this straight after, #7891) isn't
  // listed until the re-read lands.
  if (file.waiting || data.retrying) {
    return <Loading title={ACCESS_WORDS.title} onClose={onClose} />;
  }
  return (
    <Frame title={ACCESS_WORDS.title} onClose={onClose}>
      <EmptyLine line={RESOURCES_WORDS.noSuchFile} />
    </Frame>
  );
}

function FolderAccess({
  folder,
  inside,
  onClose,
}: {
  folder: ResourceFolderRow;
  inside: number;
  onClose: () => void;
}) {
  const options = useDocumentAccessOptions();
  if (options.isError && !options.data) {
    return (
      <Frame title={ACCESS_WORDS.title} onClose={onClose}>
        <ErrorCard
          title={ACCESS_WORDS.cantLoad}
          error={options.error}
          retrying={options.isFetching}
          onRetry={() => void options.refetch()}
        />
      </Frame>
    );
  }
  if (!options.data)
    return <Loading title={ACCESS_WORDS.title} onClose={onClose} />;
  return (
    <FolderAccessForm
      key={folder.id}
      folder={folder}
      start={folderAccessStart(folder, options.data)}
      options={options.data.options}
      inside={inside}
      onClose={onClose}
    />
  );
}

function FolderAccessForm({
  folder,
  start,
  options: served,
  inside,
  onClose,
}: {
  folder: ResourceFolderRow;
  start: AccessState;
  /** `access-options`' list, with who holds each (`user_ids`). */
  options: unknown;
  inside: number;
  onClose: () => void;
}) {
  const options: ChannelAccessOption[] = useMemo(
    () => selectChannelAccessOptions(served),
    [served],
  );
  const save = useSetFolderLevels();
  const reread = useRereadFolders();
  const form = useFolderAccessForm({
    folder,
    start,
    inside,
    save,
    reread,
    tell: (line) => toast({ line, track: "resource-access-screen: line" }),
    onSaved: onClose,
  });
  const { state, covers } = form;
  useFailureToast(form.failure, {
    track: "resource-access: folder save failed",
    retry: form.submit,
  });
  // Who Everyone else covers, and how many can open it, as the rows stand
  // now (#7891): both change as a row's level does.
  const counts = folderAudienceCounts(state, options);
  const everyoneLine = everyoneElseLine(counts);

  const group = (kind: AccessRow["kind"], heading: string) => {
    const rows = accessRowsOf(state, kind);
    if (rows.length === 0) return null;
    return (
      <View style={styles.section}>
        <SectionHeader title={heading} />
        <Group>
          {rows.map((row) => (
            <Row
              key={row.entry}
              title={row.name}
              meta={row.fixed ?? undefined}
              trailing={
                row.locked ? (
                  <Text style={styles.fixed}>
                    {ACCESS_WORDS.levels[shownLevel(row, state.everyoneElse)]}
                  </Text>
                ) : (
                  <Picker
                    size="small"
                    label={row.name}
                    value={shownLevel(row, state.everyoneElse)}
                    options={accessLevelOptions(
                      rowLevels(row, state.everyoneElse),
                    )}
                    onChange={(level) => form.setRow(row.entry, level)}
                  />
                )
              }
            />
          ))}
        </Group>
      </View>
    );
  };

  return (
    <Frame
      title={folder.name.split(" / ").at(-1) ?? folder.name}
      onClose={onClose}
      form={form}
    >
      <View style={styles.inset}>
        <Text style={styles.heading} accessibilityRole="header">
          {ACCESS_WORDS.title}
        </Text>
      </View>
      <Group>
        <Row
          title={ACCESS_WORDS.everyoneElse}
          meta={everyoneLine}
          wrap
          trailing={
            <Picker<EveryoneElse>
              size="small"
              label={ACCESS_WORDS.everyoneElse}
              value={state.everyoneElse}
              options={accessLevelOptions<EveryoneElse>(["view", "none"])}
              onChange={form.setEveryoneElse}
            />
          }
        />
      </Group>
      {group("tier", ACCESS_WORDS.tiers)}
      {group("role", ACCESS_WORDS.roles)}
      {inside > 0 ? (
        <Group>
          <Row
            title={ACCESS_WORDS.coversInside(inside)}
            trailing={
              <Switch
                track="resource-access-screen: covers inside"
                checked={covers}
                onCheckedChange={form.setCovers}
                label={ACCESS_WORDS.coversInside(inside)}
              />
            }
          />
        </Group>
      ) : null}
      <View style={styles.inset}>
        <Text style={styles.total} accessibilityLiveRegion="polite">
          {ACCESS_WORDS.peopleCanOpen(counts.total)}
        </Text>
      </View>
    </Frame>
  );
}

function FileAccess({
  doc,
  driveFollows,
  onClose,
}: {
  doc: ResourceDocumentRow;
  driveFollows: boolean;
  onClose: () => void;
}) {
  const query = useDocumentAccessOptions();
  const choices = documentAccessChoices(query);
  if (choices.optionsState === "loading") {
    return <Loading title={ACCESS_WORDS.title} onClose={onClose} />;
  }
  if (choices.optionsState === "error") {
    return (
      <Frame title={ACCESS_WORDS.title} onClose={onClose}>
        <ErrorCard
          title={ACCESS_WORDS.cantLoad}
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      </Frame>
    );
  }
  return (
    <FileAccessForm
      doc={doc}
      options={fileAccessOptions(choices)}
      locked={choices.locked}
      cantLimit={fileLimitLine(doc, choices, driveFollows)}
      onClose={onClose}
    />
  );
}

function FileAccessForm({
  doc,
  options,
  locked,
  cantLimit,
  onClose,
}: {
  doc: ResourceDocumentRow;
  options: ReturnType<typeof documentAccessChoices>["options"];
  locked: readonly string[];
  /** Why the file can't have a list of its own; null when it can. */
  cantLimit: string | null;
  onClose: () => void;
}) {
  const form = useFileAccessForm({
    doc,
    locked,
    save: useSetDocumentAccess(),
    tell: (line) => toast({ line, track: "resource-access-screen: line" }),
    onSaved: onClose,
  });
  const { mode } = form;
  useFailureToast(form.failure, {
    track: "resource-access: file save failed",
    retry: form.submit,
  });

  return (
    <Frame title={doc.title} onClose={onClose} form={form}>
      <View style={styles.inset}>
        <Text style={styles.heading} accessibilityRole="header">
          {ACCESS_WORDS.title}
        </Text>
      </View>
      <RadioGroup
        label={ACCESS_WORDS.title}
        value={mode}
        onChange={form.setMode}
      >
        <RadioRow
          value="folder"
          title={ACCESS_WORDS.sameAsFolder}
          meta={ACCESS_WORDS.sameAsFolderLine}
        />
        {cantLimit === null ? (
          <RadioRow
            value="only"
            title={ACCESS_WORDS.onlyThese}
            meta={ACCESS_WORDS.onlyTheseLine}
          />
        ) : null}
      </RadioGroup>
      {cantLimit !== null ? (
        <View style={styles.inset}>
          <Text style={styles.fixed}>{cantLimit}</Text>
        </View>
      ) : mode === "only" ? (
        <View style={styles.checks}>
          {options.map((option) => (
            <Checkbox
              track="resource-access-screen: option name"
              key={option.entry}
              checked={form.isPicked(option.entry)}
              disabled={form.isFixed(option.entry)}
              onCheckedChange={(on) => form.setPicked(option.entry, on)}
            >
              {option.name}
            </Checkbox>
          ))}
        </View>
      ) : null}
    </Frame>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[3] },
  inset: { paddingHorizontal: size.screenInset, gap: space[2] },
  section: { gap: space[2] },
  checks: { paddingHorizontal: size.screenInset, gap: space[3] },
  heading: { ...text("heading"), color: color.text },
  fixed: { ...text("label"), color: color.textMuted },
  total: { ...text("label", "semibold"), color: color.textMuted },
});
