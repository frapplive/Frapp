"use client";

import { useState, type ReactNode } from "react";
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
  type ResourcesData,
} from "@repo/hooks";
import { selectChannelAccessOptions } from "@repo/hooks/channel-access";
import { errorCopy } from "@repo/hooks/error-copy";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

const LEVEL_OPTIONS = (levels: readonly AccessLevel[]) =>
  levels.map((level) => ({
    value: level,
    label: ACCESS_WORDS.levels[level],
    detail: ACCESS_WORDS.levelLines[level],
  }));

function AccessFrame({
  title,
  onBack,
  action,
  children,
}: {
  title: string;
  onBack: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Pane aria-label={title}>
      <PaneHeader
        title={title}
        back={{ to: RESOURCES_WORDS.documents, onBack }}
        compact
        action={action}
      />
      <PaneBody className="fr:gap-4">{children}</PaneBody>
    </Pane>
  );
}

function AccessLoading({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <AccessFrame title={title} onBack={onBack}>
      <Skeleton label={ACCESS_WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    </AccessFrame>
  );
}

/**
 * A folder's "Who can see and edit" (3C9, #7301; boards R4Access, R4Levels):
 * in place of the Resources pane, for whoever can manage the folder. One row
 * per tier and role at No access, Can view, Can edit or Can manage, and
 * Everyone else at Can view or No access; a row the member can't change
 * says why. "Covers the N folders inside" saves the same lists on the
 * folders inside that held the folder's own. The rows are worked out once
 * for both apps (`@repo/hooks/resource-access`).
 */
export function FolderAccessPane({
  folder,
  data,
  onBack,
}: {
  folder: ResourceFolderRow;
  data: ResourcesData;
  onBack: () => void;
}) {
  const options = useDocumentAccessOptions();
  const title = `${ACCESS_WORDS.title} · ${folder.name}`;
  if (options.isError && !options.data) {
    return (
      <AccessFrame title={title} onBack={onBack}>
        <ErrorCard
          title={ACCESS_WORDS.cantLoad}
          error={options.error}
          retrying={options.isFetching}
          onRetry={() => void options.refetch()}
        />
      </AccessFrame>
    );
  }
  if (!options.data) return <AccessLoading title={title} onBack={onBack} />;
  const state = folderAccessState(
    folder,
    selectChannelAccessOptions(options.data.options),
    {
      keptTiers: options.data.kept_tiers,
      outranking: options.data.outranking,
    },
  );
  // Keyed by the lists as read: a save refused because they changed
  // meanwhile re-reads them and starts the rows again from what's there.
  const key = JSON.stringify([folder.who_can_see, folder.can_edit, folder.can_manage]);
  return (
    <FolderAccessForm
      key={key}
      title={title}
      folder={folder}
      start={state}
      inside={foldersInsideCount(folder.name, data.folderRows ?? [])}
      onBack={onBack}
    />
  );
}

function FolderAccessForm({
  title,
  folder,
  start,
  inside,
  onBack,
}: {
  title: string;
  folder: ResourceFolderRow;
  start: AccessState;
  inside: number;
  onBack: () => void;
}) {
  const [state, setState] = useState(start);
  const [covers, setCovers] = useState(inside > 0);
  const [failure, setFailure] = useState<string | null>(null);
  const save = useSetFolderLevels();
  const changed = folderAccessChanged(state, folder);

  const submit = () => {
    if (!changed && !covers) {
      onBack();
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
                ? ACCESS_WORDS.savedInside(
                    saved.folders_inside_changed,
                    saved.folders_inside_kept,
                  )
                : ACCESS_WORDS.saved,
          });
          onBack();
        },
        onError: (error) =>
          setFailure(
            statusOf(error) === 409
              ? ACCESS_WORDS.changedMeanwhile
              : errorCopy(error, undefined, { serverWritesForMembers: true }),
          ),
      },
    );
  };

  const group = (kind: AccessRow["kind"], heading: string) => {
    const rows = state.rows.filter((row) => row.kind === kind);
    if (rows.length === 0) return null;
    return (
      <section className="fr:flex fr:flex-col fr:gap-2">
        <h3 className="fr:m-0 fr:text-meta fr:font-semibold fr:text-text-muted">
          {heading}
        </h3>
        <Group>
          {rows.map((row) => (
            <div key={row.entry} className="fr:border-t fr:border-line fr:first:border-t-0">
              <Row
                title={row.name}
                meta={row.fixed ?? undefined}
                trailing={
                  row.locked ? (
                    <span className="fr:text-label fr:text-text-muted">
                      {ACCESS_WORDS.levels[shownLevel(row, state.everyoneElse)]}
                    </span>
                  ) : (
                    <Picker
                      label={row.name}
                      align="end"
                      value={shownLevel(row, state.everyoneElse)}
                      options={LEVEL_OPTIONS(rowLevels(row, state.everyoneElse))}
                      onChange={(level) =>
                        setState((current) => withRowLevel(current, row.entry, level))
                      }
                    />
                  )
                }
              />
            </div>
          ))}
        </Group>
      </section>
    );
  };

  return (
    <AccessFrame
      title={title}
      onBack={onBack}
      action={
        <Button variant="main" size="small" pending={save.isPending} onClick={submit}>
          {RESOURCES_WORDS.save}
        </Button>
      }
    >
      {failure ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {failure}
        </p>
      ) : null}
      <Group>
        <Row
          title={ACCESS_WORDS.everyoneElse}
          trailing={
            <Picker<EveryoneElse>
              label={ACCESS_WORDS.everyoneElse}
              align="end"
              value={state.everyoneElse}
              options={LEVEL_OPTIONS(["view", "none"]) as { value: EveryoneElse; label: string; detail: string }[]}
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
    </AccessFrame>
  );
}

/**
 * A file's "Who can see" (3C9, #7301): the same as its folder, or only the
 * tiers and roles picked, of those who see the folder (`chapter-docs.md`
 * § Who can see). The tiers the member can't leave off are ticked and
 * fixed.
 */
export function FileAccessPane({
  doc,
  onBack,
}: {
  doc: ResourceDocumentRow;
  onBack: () => void;
}) {
  const query = useDocumentAccessOptions();
  const choices = documentAccessChoices(query);
  const title = `${ACCESS_WORDS.fileTitle} · ${doc.title}`;
  if (choices.optionsState === "loading") {
    return <AccessLoading title={title} onBack={onBack} />;
  }
  if (choices.optionsState === "error") {
    return (
      <AccessFrame title={title} onBack={onBack}>
        <ErrorCard
          title={ACCESS_WORDS.cantLoad}
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      </AccessFrame>
    );
  }
  return (
    <FileAccessForm
      key={doc.id}
      title={title}
      doc={doc}
      options={choices.options.filter(
        (option) => (option.kind === "tier" || option.kind === "role") && !option.hidden,
      )}
      locked={choices.locked}
      canLimit={choices.canLimit}
      onBack={onBack}
    />
  );
}

function FileAccessForm({
  title,
  doc,
  options,
  locked,
  canLimit,
  onBack,
}: {
  title: string;
  doc: ResourceDocumentRow;
  options: ReturnType<typeof documentAccessChoices>["options"];
  locked: readonly string[];
  canLimit: boolean;
  onBack: () => void;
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
      {
        id: doc.id,
        who_can_see: fileAccessBody(mode === "folder" ? null : picked, locked),
      },
      {
        onSuccess: () => {
          toast({ line: ACCESS_WORDS.saved });
          onBack();
        },
        onError: (error) => setFailure(errorCopy(error, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  return (
    <AccessFrame
      title={title}
      onBack={onBack}
      action={
        <Button
          variant="main"
          size="small"
          pending={save.isPending}
          unmet={mode === "only" && picked.length === 0 ? ACCESS_WORDS.onlyThese : null}
          onClick={submit}
        >
          {RESOURCES_WORDS.save}
        </Button>
      }
    >
      {failure ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {failure}
        </p>
      ) : null}
      <RadioGroup value={mode} onChange={(next) => setMode(next)} label={ACCESS_WORDS.fileTitle}>
        <RadioRow value="folder" title={ACCESS_WORDS.sameAsFolder} meta={ACCESS_WORDS.sameAsFolderLine} />
        {canLimit ? (
          <RadioRow value="only" title={ACCESS_WORDS.onlyThese} meta={ACCESS_WORDS.onlyTheseLine} />
        ) : null}
      </RadioGroup>
      {!canLimit ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{ACCESS_WORDS.noOptions}</p>
      ) : mode === "only" ? (
        <Group className="fr:px-4 fr:py-3">
          <div className="fr:flex fr:flex-col fr:gap-3">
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
          </div>
        </Group>
      ) : null}
    </AccessFrame>
  );
}
