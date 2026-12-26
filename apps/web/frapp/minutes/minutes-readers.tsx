"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MinutesEditor } from "@repo/hooks/minutes-editor";
import { PaperChip } from "@repo/ui/web/paper-chip";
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
import { AudienceMark } from "../resources/resource-rows";
import { MoveResourceDialog } from "../resources/resource-move";
import { accessPath } from "../resources/resource-paths";
import { Checkbox } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { FOCUS_CLASS, FOCUS_ON_PAPER_CLASS } from "../ui/focus";
import { PropertyRow } from "../ui/form-pane";
import { HoverWord } from "../ui/hover-word";
import { PickerPill } from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";

const C = MINUTES_READERS_COPY;

/**
 * Who can read a set of minutes, on the one-page editor under the date
 * line (#7891, step B of #7889): Readers, a pill naming them with how many
 * ("Actives · 38") that opens the list of groups the meeting invites, and
 * Filed in, the folder they are (to be) filed in. What each says is
 * `useMinutesReadersPicker` (`@repo/hooks/minutes-readers`), which the
 * phone's editor draws too. A draft's ticks save through the editor's own
 * save (`saveReaders`); posted minutes change their Documents row.
 */
export function MinutesReadersRows({
  editor,
  leave,
}: {
  editor: MinutesEditor;
  /** Leaving the page for the folder's editor, through the unsaved guard. */
  leave: (go: () => void) => void;
}) {
  const picker = useMinutesReadersPicker(
    editor.meeting,
    editor.isDraft ? editor.saveReaders : undefined,
  );
  const router = useRouter();
  if (picker.status === "loading" || !picker.view) {
    if (picker.status === "error") {
      return (
        <ErrorCard
          title={C.cantLoad}
          error={picker.error}
          retryLabel={C.retry}
          onRetry={picker.retry}
        />
      );
    }
    return (
      <Skeleton label={C.loading}>
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="none" size="compact" />
      </Skeleton>
    );
  }
  const view = picker.view;
  const folder = view.folder;
  return (
    <Group>
      <PropertyRow label={C.readers}>
        <ReadersPicker
          picker={picker}
          view={view}
          onEditFolder={
            picker.canEditFolder && folder
              ? () =>
                  leave(() => router.push(accessPath(folder.id, folder.name)))
              : null
          }
        />
      </PropertyRow>
      <PropertyRow label={C.filedIn}>
        <FiledIn picker={picker} view={view} draft={editor.isDraft} />
      </PropertyRow>
    </Group>
  );
}

/** The Readers pill and its list. */
function ReadersPicker({
  picker,
  view,
  onEditFolder,
}: {
  picker: MinutesReadersPicker;
  view: MinutesReadersView;
  /** Edit folder, for someone who manages the folder; null hides it. */
  onEditFolder: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  const toggle = async (entry: string) => {
    const failure = await picker.toggle(entry);
    if (failure)
      errorToast({ line: failure, track: "minutes-readers: failure" });
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      label={C.heading}
      trigger={
        <PickerPill
          label={C.readers}
          shown={view.pill}
          lead={<AudienceMark open={view.open} />}
          aria-haspopup="dialog"
        />
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-1">
        <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
          {C.heading}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {picker.canChange ? C.headingLine : C.headingLineReadOnly}
        </p>
      </div>
      <ul
        aria-label={C.readers}
        className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-3 fr:p-0"
      >
        {view.rows.map((row) => (
          <ReaderRow
            key={row.entry}
            row={row}
            canChange={picker.canChange}
            saving={picker.saving}
            onToggle={() => void toggle(row.entry)}
          />
        ))}
      </ul>
      <div className="fr:flex fr:items-start fr:gap-3 fr:border-t fr:border-line fr:pt-3">
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:text-text-muted">
          {view.folderLine}
        </p>
        {onEditFolder ? (
          <LinkButton
            size="meta"
            className="fr:shrink-0"
            onClick={onEditFolder}
          >
            {C.editFolder}
          </LinkButton>
        ) : null}
      </div>
    </Popover>
  );
}

/**
 * One group in the list. A group that can be added or taken off is a
 * checkbox; one the folder or the rank rule keeps is a fact, its tick
 * drawn plain (frapp-ui.md § Locked); one the meeting
 * doesn't invite is greyed and says so.
 */
function ReaderRow({
  row,
  canChange,
  saving,
  onToggle,
}: {
  row: MinutesReaderRow;
  canChange: boolean;
  saving: boolean;
  onToggle: () => void;
}) {
  const words = (
    <span className="fr:flex fr:flex-col">
      <span>{row.label}</span>
      {row.detail ? (
        <span className="fr:text-meta fr:text-text-muted">{row.detail}</span>
      ) : null}
    </span>
  );
  const off = row.kind === "notInvited";
  return (
    <li
      data-reader={row.kind}
      className={cn(
        "fr:flex fr:items-start fr:gap-3 fr:text-label",
        off ? "fr:text-text-off" : "fr:text-text",
      )}
    >
      <div className="fr:min-w-0 fr:flex-1">
        {row.tickable && canChange ? (
          <Checkbox
            checked={row.ticked}
            disabled={saving}
            onCheckedChange={onToggle}
          >
            {words}
          </Checkbox>
        ) : (
          <div className="fr:flex fr:items-start fr:gap-3">
            <span className="fr:mt-px fr:flex fr:size-icon fr:shrink-0 fr:items-center fr:justify-center">
              {row.ticked ? (
                <S.check
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-muted"
                />
              ) : null}
            </span>
            {words}
          </div>
        )}
      </div>
      <span className="fr:shrink-0 fr:text-meta fr:text-text-muted fr:tabular-nums">
        {row.count.toLocaleString("en-US")}
      </span>
    </li>
  );
}

/**
 * Filed in: the folder's name. A draft's folder is picked as it posts, so
 * there it is words with the line saying so; posted minutes move from here
 * for whoever may move them, through the same Move as Resources'.
 */
function FiledIn({
  picker,
  view,
  draft,
}: {
  picker: MinutesReadersPicker;
  view: MinutesReadersView;
  draft: boolean;
}) {
  const [moving, setMoving] = useState(false);
  const shown = minutesFiledIn(view);
  if (!draft && picker.canMove && picker.row && picker.resources) {
    return (
      <>
        <PickerPill
          label={C.filedIn}
          shown={shown}
          aria-haspopup="dialog"
          onClick={() => setMoving(true)}
        />
        <MoveResourceDialog
          files={moving ? [picker.row] : []}
          data={picker.resources}
          onClose={() => setMoving(false)}
        />
      </>
    );
  }
  return (
    <span className="fr:flex fr:min-w-0 fr:flex-col fr:items-end">
      <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
        {shown}
      </span>
      {draft ? (
        <span className="fr:text-meta fr:text-text-muted">
          {C.filedInDraft}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The minutes' lock chip (#7891): who can read them in a word or two, and
 * on hover or focus how many ("38 can read", the hover-word rule in
 * spec/ui/design-system/frapp-ui.md § HoverWord); its accessible
 * name keeps the whole line ("38 can read: Actives, President, + New
 * members"), which the readers list also shows. An open marker in place of the lock when the folder is
 * open to the whole chapter. On posted minutes, and beside the Draft chip
 * on the event page, so a secretary sees who will read a draft before
 * posting it. It changes nothing, so it reads the readers alone, never the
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
export function MinutesReadersOnPaper({ view }: { view: MinutesReadersView }) {
  return <ReadersChip view={view} onPaper />;
}

function ReadersChip({
  view,
  onPaper = false,
}: {
  view: MinutesReadersView;
  onPaper?: boolean;
}) {
  return (
    <HoverWord word={MINUTES_READERS_COPY.canRead(view.total, "")}>
      <button
        type="button"
        aria-label={`${view.name}. ${view.line}`}
        className={cn(
          "fr:cursor-default fr:border-0 fr:bg-transparent fr:p-0",
          onPaper
            ? cn(
                "fr:max-w-full fr:self-start fr:rounded-full",
                FOCUS_ON_PAPER_CLASS,
              )
            : cn("fr:rounded-chip", FOCUS_CLASS),
        )}
      >
        {onPaper ? (
          <PaperChip
            size="small"
            word={view.name}
            lead={<AudienceMark open={view.open} onPaper />}
          />
        ) : (
          <Chip lead={<AudienceMark open={view.open} />}>{view.name}</Chip>
        )}
      </button>
    </HoverWord>
  );
}
