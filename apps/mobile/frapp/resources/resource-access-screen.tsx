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
  useDocumentFolders,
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
  folderAccessStart,
  useFileAccessForm,
} from "@repo/hooks/resource-access-forms";
import {
  selectChannelAccessOptions,
  type ChannelAccessOption,
} from "@repo/hooks/channel-access";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

function Frame({
  title,
  onClose,
  action,
  children,
}: {
  title: string;
  onClose: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Screen
      header={
        <Header lead="close" title={title} onLead={onClose} action={action} />
      }
    >
      <View style={styles.form}>{children}</View>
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
 * Who can see and edit on the phone (3C9, #7301; R4Phones): web's
 * `resources/resource-access.tsx` as a pushed screen, for a folder by its
 * id, or a file's Who can see by its id.
 */
export function ResourceAccessScreen({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const data = useResourcesData();
  // The same query as the library's: a folder just made (New folder opens
  // this straight after, #7891) isn't listed until the re-read lands.
  const folderRead = useDocumentFolders({ enabled: false });
  if (data.failed) {
    return (
      <Frame title={ACCESS_WORDS.title} onClose={onClose}>
        <View style={styles.inset}>
          <ErrorCard
            title={RESOURCES_WORDS.cantLoad}
            error={data.error}
            retrying={data.retrying}
            onRetry={data.retry}
          />
        </View>
      </Frame>
    );
  }
  if (!data.index || !data.folderRows) {
    return <Loading title={ACCESS_WORDS.title} onClose={onClose} />;
  }
  const folder = data.folderRows.find((row) => row.id === id);
  if (folder && folder.my_level === "manage") {
    return (
      <FolderAccess
        folder={folder}
        inside={foldersInsideCount(folder.name, data.folderRows)}
        onClose={onClose}
      />
    );
  }
  const doc = data.index.documents.find((row) => row.id === id);
  if (doc) return <FileAccess doc={doc} onClose={onClose} />;
  if (folderRead.isFetching) {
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
        <View style={styles.inset}>
          <ErrorCard
            title={ACCESS_WORDS.cantLoad}
            error={options.error}
            retrying={options.isFetching}
            onRetry={() => void options.refetch()}
          />
        </View>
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
  const folders = useDocumentFolders({ enabled: false });
  const form = useFolderAccessForm({
    folder,
    start,
    inside,
    save,
    reread: () => folders.refetch(),
    onSaved: (line) => {
      toast({ line, track: "resource-access-screen: line" });
      onClose();
    },
  });
  const { state, covers, failure } = form;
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
      action={
        <Button
          variant="main"
          size="base"
          label={RESOURCES_WORDS.save}
          pending={form.pending}
          onPress={form.submit}
        />
      }
    >
      <View style={styles.inset}>
        <Text style={styles.heading} accessibilityRole="header">
          {ACCESS_WORDS.title}
        </Text>
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
      </View>
      <Group>
        <Row
          title={ACCESS_WORDS.everyoneElse}
          meta={everyoneLine}
          wrap
          trailing={
            <Picker<EveryoneElse>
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
  onClose,
}: {
  doc: ResourceDocumentRow;
  onClose: () => void;
}) {
  const query = useDocumentAccessOptions();
  const choices = documentAccessChoices(query);
  if (choices.optionsState === "loading") {
    return <Loading title={ACCESS_WORDS.fileTitle} onClose={onClose} />;
  }
  if (choices.optionsState === "error") {
    return (
      <Frame title={ACCESS_WORDS.fileTitle} onClose={onClose}>
        <View style={styles.inset}>
          <ErrorCard
            title={ACCESS_WORDS.cantLoad}
            error={query.error}
            retrying={query.isFetching}
            onRetry={() => void query.refetch()}
          />
        </View>
      </Frame>
    );
  }
  return (
    <FileAccessForm
      doc={doc}
      options={fileAccessOptions(choices)}
      locked={choices.locked}
      canLimit={choices.canLimit}
      onClose={onClose}
    />
  );
}

function FileAccessForm({
  doc,
  options,
  locked,
  canLimit,
  onClose,
}: {
  doc: ResourceDocumentRow;
  options: ReturnType<typeof documentAccessChoices>["options"];
  locked: readonly string[];
  canLimit: boolean;
  onClose: () => void;
}) {
  const form = useFileAccessForm({
    doc,
    locked,
    save: useSetDocumentAccess(),
    onSaved: (line) => {
      toast({ line, track: "resource-access-screen: line" });
      onClose();
    },
  });
  const { mode, failure } = form;

  return (
    <Frame
      title={doc.title}
      onClose={onClose}
      action={
        <Button
          variant="main"
          size="base"
          label={RESOURCES_WORDS.save}
          pending={form.pending}
          unmet={form.unmet}
          onPress={form.submit}
        />
      }
    >
      <View style={styles.inset}>
        <Text style={styles.heading} accessibilityRole="header">
          {ACCESS_WORDS.fileTitle}
        </Text>
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
      </View>
      <RadioGroup
        label={ACCESS_WORDS.fileTitle}
        value={mode}
        onChange={form.setMode}
      >
        <RadioRow
          value="folder"
          title={ACCESS_WORDS.sameAsFolder}
          meta={ACCESS_WORDS.sameAsFolderLine}
        />
        {canLimit ? (
          <RadioRow
            value="only"
            title={ACCESS_WORDS.onlyThese}
            meta={ACCESS_WORDS.onlyTheseLine}
          />
        ) : null}
      </RadioGroup>
      {!canLimit ? (
        <View style={styles.inset}>
          <Text style={styles.fixed}>{ACCESS_WORDS.noOptions}</Text>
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
  failure: { ...text("meta"), color: color.bad },
  total: { ...text("label", "semibold"), color: color.textMuted },
});
