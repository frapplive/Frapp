import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { statusOf } from "@repo/api-sdk";
import {
  ACCESS_WORDS,
  RESOURCES_WORDS,
  documentAccessChoices,
  fileAccessBody,
  folderAccessBody,
  folderAccessChanged,
  folderAccessState,
  foldersInsideCount,
  rowLevels,
  shownLevel,
  useDocumentAccessOptions,
  useResourcesData,
  useSetDocumentAccess,
  useSetFolderLevels,
  withEveryoneElse,
  withRowLevel,
  type AccessLevel,
  type AccessRow,
  type AccessState,
  type EveryoneElse,
  type ResourceDocumentRow,
  type ResourceFolderRow,
} from "@repo/hooks";
import { selectChannelAccessOptions } from "@repo/hooks/channel-access";
import { errorCopy } from "@repo/hooks/error-copy";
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

const LEVEL_OPTIONS = <T extends AccessLevel>(levels: readonly T[]) =>
  levels.map((level) => ({
    value: level,
    label: ACCESS_WORDS.levels[level],
    detail: ACCESS_WORDS.levelLines[level],
  }));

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
    <Screen header={<Header lead="close" title={title} onLead={onClose} action={action} />}>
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
  if (!options.data) return <Loading title={ACCESS_WORDS.title} onClose={onClose} />;
  const start = folderAccessState(
    folder,
    selectChannelAccessOptions(options.data.options),
    { keptTiers: options.data.kept_tiers, outranking: options.data.outranking },
  );
  return (
    <FolderAccessForm
      key={JSON.stringify([folder.who_can_see, folder.can_edit, folder.can_manage])}
      folder={folder}
      start={start}
      inside={inside}
      onClose={onClose}
    />
  );
}

function FolderAccessForm({
  folder,
  start,
  inside,
  onClose,
}: {
  folder: ResourceFolderRow;
  start: AccessState;
  inside: number;
  onClose: () => void;
}) {
  const [state, setState] = useState(start);
  const [covers, setCovers] = useState(inside > 0);
  const [failure, setFailure] = useState<string | null>(null);
  const save = useSetFolderLevels();

  const submit = () => {
    if (!folderAccessChanged(state, folder) && !covers) {
      onClose();
      return;
    }
    setFailure(null);
    save.mutate(
      {
        id: folder.id,
        ...folderAccessBody(state),
        include_folders_inside: inside > 0 && covers,
      },
      {
        onSuccess: (saved) => {
          toast({
            line:
              inside > 0 && covers
                ? ACCESS_WORDS.savedInside(saved.folders_inside_changed, saved.folders_inside_kept)
                : ACCESS_WORDS.saved,
          });
          onClose();
        },
        onError: (error) =>
          setFailure(
            statusOf(error) === 409 ? ACCESS_WORDS.changedMeanwhile : errorCopy(error, undefined, { serverWritesForMembers: true }),
          ),
      },
    );
  };

  const group = (kind: AccessRow["kind"], heading: string) => {
    const rows = state.rows.filter((row) => row.kind === kind);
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
                    options={LEVEL_OPTIONS(rowLevels(row, state.everyoneElse))}
                    onChange={(level) =>
                      setState((current) => withRowLevel(current, row.entry, level))
                    }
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
          pending={save.isPending}
          onPress={submit}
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
          trailing={
            <Picker<EveryoneElse>
              label={ACCESS_WORDS.everyoneElse}
              value={state.everyoneElse}
              options={LEVEL_OPTIONS<EveryoneElse>(["view", "none"])}
              onChange={(next) => setState((current) => withEveryoneElse(current, next))}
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
                checked={covers}
                onCheckedChange={setCovers}
                label={ACCESS_WORDS.coversInside(inside)}
              />
            }
          />
        </Group>
      ) : null}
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
      options={choices.options.filter(
        (option) => (option.kind === "tier" || option.kind === "role") && !option.hidden,
      )}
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
  const [mode, setMode] = useState<"folder" | "only">(
    doc.who_can_see === null ? "folder" : "only",
  );
  const [picked, setPicked] = useState<string[]>(doc.who_can_see ?? [...locked]);
  const [failure, setFailure] = useState<string | null>(null);
  const save = useSetDocumentAccess();
  const fixed = new Set(locked.map((entry) => entry.toLowerCase()));

  const submit = () => {
    setFailure(null);
    save.mutate(
      { id: doc.id, who_can_see: fileAccessBody(mode === "folder" ? null : picked, locked) },
      {
        onSuccess: () => {
          toast({ line: ACCESS_WORDS.saved });
          onClose();
        },
        onError: (error) => setFailure(errorCopy(error, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  return (
    <Frame
      title={doc.title}
      onClose={onClose}
      action={
        <Button
          variant="main"
          size="base"
          label={RESOURCES_WORDS.save}
          pending={save.isPending}
          unmet={mode === "only" && picked.length === 0 ? ACCESS_WORDS.onlyThese : null}
          onPress={submit}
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
      <RadioGroup label={ACCESS_WORDS.fileTitle} value={mode} onChange={setMode}>
        <RadioRow value="folder" title={ACCESS_WORDS.sameAsFolder} meta={ACCESS_WORDS.sameAsFolderLine} />
        {canLimit ? (
          <RadioRow value="only" title={ACCESS_WORDS.onlyThese} meta={ACCESS_WORDS.onlyTheseLine} />
        ) : null}
      </RadioGroup>
      {!canLimit ? (
        <View style={styles.inset}>
          <Text style={styles.fixed}>{ACCESS_WORDS.noOptions}</Text>
        </View>
      ) : mode === "only" ? (
        <View style={styles.checks}>
          {options.map((option) => {
            const always = fixed.has(option.entry.toLowerCase());
            return (
              <Checkbox
                key={option.entry}
                checked={always || picked.includes(option.entry)}
                disabled={always}
                onCheckedChange={(on) =>
                  setPicked((current) =>
                    on
                      ? [...current, option.entry]
                      : current.filter((entry) => entry !== option.entry),
                  )
                }
              >
                {option.name}
              </Checkbox>
            );
          })}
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
});
