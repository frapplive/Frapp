"use client";

import type { ReactNode } from "react";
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
  useRereadFolders,
  useFolderAccessForm,
  useResourceFile,
  useResourcesData,
  useSetDocumentAccess,
  useSetFolderLevels,
  type AccessRow,
  type AccessState,
  type EveryoneElse,
  type ResourceDocumentRow,
  type ResourceFolderRow,
  type ResourcesData,
  type ResourcesFailure,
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
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { RadioGroup, RadioRow } from "@repo/ui/web/radio";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { toast } from "@repo/ui/web/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { useSearchParams } from "@repo/ui/web/page-move";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { useDocumentsOpen } from "./resources-open";

const PARAMS = WEB_ADDRESS_PARAMS.documents;

/**
 * A folder's or a file's Permissions at its address (`accessPath`), for
 * whoever may set them.
 */
export function PermissionsRecord() {
  return useDocumentsOpen() ? <OpenPermissions /> : <AccessLoading />;
}

function OpenPermissions() {
  const id = useSearchParams().get(PARAMS.access) ?? "";
  const { finish } = useAddress();
  const data = useResourcesData();
  const folder = data.folderRows?.find((row) => row.id === id);
  // Its own read only for an id that is no folder's.
  const file = useResourceFile(folder ? "" : id, data.index);
  const mine = folder?.my_level === "manage";
  // A folder just made (New folder opens its Permissions straight away) isn't
  // in the list until the folders' re-read lands: wait for it rather than say
  // there is no such folder.
  const reading = !data.index || (!folder && (file.waiting || data.retrying));
  useLeaveUnopened(!reading && !mine && !file.doc && !file.failed);
  const onSaved = () => finish();
  if (data.failed) return <AccessFailed failed={data} />;
  if (folder && mine && data.index) {
    return <FolderAccessPane folder={folder} data={data} onSaved={onSaved} />;
  }
  if (file.doc) {
    return (
      <FileAccessPane
        doc={file.doc}
        driveFollows={data.driveFollows}
        onSaved={onSaved}
      />
    );
  }
  if (file.failed) return <AccessFailed failed={file.failed} />;
  return <AccessLoading />;
}

/**
 * The pane: its name, and the folder or file it is of once that is read.
 * What was changed is kept when it is left by its arrow or something takes
 * its place; its X asks first, then lets it go (`FormPane`).
 */
function AccessFrame({
  of,
  form,
  children,
}: {
  of?: string;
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
  const { title } = ACCESS_WORDS;
  const guard = useUnsavedGuard({ changed: form?.changed ?? false });
  return (
    <Pane aria-label={of ? `${title} · ${of}` : title}>
      <PaneHeader
        title={title}
        compact
        onLeave={(go, way) => {
          if (!form || way === "back") go();
          else
            guard.attempt(() => {
              form.discard();
              go();
            });
        }}
        action={
          form ? (
            <Button
              label={RESOURCES_WORDS.save}
              variant="main"
              size="small"
              pending={form.pending}
              unmet={form.unmet}
              onClick={form.submit}
            />
          ) : undefined
        }
      />
      <PaneBody className="fr:gap-4">
        {form?.restored ? <DraftRestored onDiscard={form.discard} /> : null}
        {/* In the page, so it shows at the side too, where the header has
            room for its title only. */}
        {of ? (
          <p className="fr:m-0 fr:text-title fr:text-text fr:wrap-anywhere">
            {of}
          </p>
        ) : null}
        {children}
      </PaneBody>
      {guard.dialog}
    </Pane>
  );
}

/** When what it is of didn't load. */
function AccessFailed({ failed }: { failed: ResourcesFailure }) {
  return (
    <AccessFrame>
      <ErrorCard
        title={ACCESS_WORDS.cantLoad}
        error={failed.error}
        retrying={failed.retrying}
        onRetry={failed.retry}
      />
    </AccessFrame>
  );
}

function AccessLoading({ of }: { of?: string }) {
  return (
    <AccessFrame of={of}>
      <Skeleton label={ACCESS_WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    </AccessFrame>
  );
}

/**
 * A folder's Permissions (3C9, #7301; boards R4Access, R4Levels):
 * for whoever can manage the folder. One row
 * per tier and role at No access, Can view, Can edit or Can manage, and
 * Everyone else at Can view or No access; a row the member can't change
 * says why. "Covers the N folders inside" saves the same lists on the
 * folders inside that held the folder's own. The rows are worked out once
 * for both apps (`@repo/hooks/resource-access`).
 */
function FolderAccessPane({
  folder,
  data,
  onSaved,
}: {
  folder: ResourceFolderRow;
  data: ResourcesData;
  onSaved: () => void;
}) {
  const options = useDocumentAccessOptions();
  if (options.isError && !options.data) {
    return (
      <AccessFrame of={folder.name}>
        <ErrorCard
          title={ACCESS_WORDS.cantLoad}
          error={options.error}
          retrying={options.isFetching}
          onRetry={() => void options.refetch()}
        />
      </AccessFrame>
    );
  }
  if (!options.data) return <AccessLoading of={folder.name} />;
  return (
    <FolderAccessForm
      key={folder.id}
      folder={folder}
      start={folderAccessStart(folder, options.data)}
      options={selectChannelAccessOptions(options.data.options)}
      inside={foldersInsideCount(folder.name, data.folderRows ?? [])}
      onSaved={onSaved}
    />
  );
}

function FolderAccessForm({
  folder,
  start,
  options,
  inside,
  onSaved,
}: {
  folder: ResourceFolderRow;
  start: AccessState;
  /** The chapter's tiers and roles, each with who holds it, to count by. */
  options: readonly ChannelAccessOption[];
  inside: number;
  onSaved: () => void;
}) {
  const save = useSetFolderLevels();
  const reread = useRereadFolders();
  const form = useFolderAccessForm({
    folder,
    start,
    inside,
    save,
    reread,
    keep: true,
    onSaved: (line) => {
      toast({ line, track: "resource-access: line" });
      onSaved();
    },
  });
  const { state, covers } = form;
  useFailureToast(form.failure, {
    track: "resource-access: folder save failed",
    retry: form.submit,
  });
  // Who the rows let in, as they stand (#7891): who Everyone else covers,
  // and how many can open the folder, counted again on every change.
  const counts = folderAudienceCounts(state, options);

  const group = (kind: AccessRow["kind"], heading: string) => {
    const rows = accessRowsOf(state, kind);
    if (rows.length === 0) return null;
    return (
      <section className="fr:flex fr:flex-col fr:gap-2">
        <h3 className="fr:m-0 fr:text-meta fr:font-semibold fr:text-text-muted">
          {heading}
        </h3>
        <Group>
          {rows.map((row) => (
            <div
              key={row.entry}
              className="fr:border-t fr:border-line fr:first:border-t-0"
            >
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
                      options={accessLevelOptions(
                        rowLevels(row, state.everyoneElse),
                      )}
                      onChange={(level) => form.setRow(row.entry, level)}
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
    <AccessFrame of={folder.name} form={form}>
      <Group>
        <Row
          title={ACCESS_WORDS.everyoneElse}
          meta={everyoneElseLine(counts)}
          wrap
          trailing={
            <Picker<EveryoneElse>
              label={ACCESS_WORDS.everyoneElse}
              align="end"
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
                track="resource-access: covers inside"
                checked={covers}
                onCheckedChange={form.setCovers}
                label={ACCESS_WORDS.coversInside(inside)}
              />
            }
          />
        </Group>
      ) : null}
      <p
        aria-live="polite"
        className="fr:m-0 fr:text-meta fr:text-text-muted fr:tabular-nums"
      >
        {ACCESS_WORDS.peopleCanOpen(counts.total)}
      </p>
    </AccessFrame>
  );
}

/**
 * A file's Permissions (3C9, #7301): the same as its folder, or only the
 * tiers and roles picked, of those who see the folder (`chapter-docs.md`
 * § Who can see). The tiers the member can't leave off are ticked and
 * fixed.
 */
function FileAccessPane({
  doc,
  driveFollows,
  onSaved,
}: {
  doc: ResourceDocumentRow;
  /** `ResourcesData.driveFollows`. */
  driveFollows: boolean;
  onSaved: () => void;
}) {
  const query = useDocumentAccessOptions();
  const choices = documentAccessChoices(query);
  if (choices.optionsState === "loading") {
    return <AccessLoading of={doc.title} />;
  }
  if (choices.optionsState === "error") {
    return (
      <AccessFrame of={doc.title}>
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
      doc={doc}
      options={fileAccessOptions(choices)}
      locked={choices.locked}
      cantLimit={fileLimitLine(doc, choices, driveFollows)}
      onSaved={onSaved}
    />
  );
}

function FileAccessForm({
  doc,
  options,
  locked,
  cantLimit,
  onSaved,
}: {
  doc: ResourceDocumentRow;
  options: ReturnType<typeof documentAccessChoices>["options"];
  locked: readonly string[];
  /** Why the file can't have a list of its own; null when it can. */
  cantLimit: string | null;
  onSaved: () => void;
}) {
  const form = useFileAccessForm({
    doc,
    locked,
    save: useSetDocumentAccess(),
    keep: true,
    onSaved: (line) => {
      toast({ line, track: "resource-access: line" });
      onSaved();
    },
  });
  const { mode } = form;
  useFailureToast(form.failure, {
    track: "resource-access: file save failed",
    retry: form.submit,
  });

  return (
    <AccessFrame of={doc.title} form={form}>
      <RadioGroup
        value={mode}
        onChange={form.setMode}
        label={ACCESS_WORDS.title}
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
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{cantLimit}</p>
      ) : mode === "only" ? (
        <Group className="fr:px-4 fr:py-3">
          <div className="fr:flex fr:flex-col fr:gap-3">
            {options.map((option) => (
              <Checkbox
                track="resource-access: option name"
                key={option.entry}
                checked={form.isPicked(option.entry)}
                disabled={form.isFixed(option.entry)}
                onCheckedChange={(on) => form.setPicked(option.entry, on)}
              >
                {option.name}
              </Checkbox>
            ))}
          </div>
        </Group>
      ) : null}
    </AccessFrame>
  );
}
