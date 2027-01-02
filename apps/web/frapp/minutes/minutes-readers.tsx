"use client";

import { useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { PaperChip } from "@repo/ui/web/paper-chip";
import {
  minutesFiledIn,
  useMinutesReadersPicker,
  useMinutesReadersView,
  type MinutesReaderRow,
  type MinutesReadersPicker,
} from "@repo/hooks/minutes-readers";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { MINUTES_READERS_COPY } from "@repo/validation";
import { AudienceMark } from "../resources/resource-rows";
import { MoveResourceDialog } from "../resources/resource-move";
import { accessPath } from "../resources/resource-paths";
import { Checkbox } from "@repo/ui/web/checkbox";
import { cn } from "../ui/cn";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { useRouter } from "@repo/ui/web/page-move";

const C = MINUTES_READERS_COPY;

type Meeting = Pick<MeetingMinutes, "id" | "status">;

/**
 * On the ticket of minutes being written (#7891): who can read them, and
 * where posted ones are filed, a pill each. Filed in is there only for
 * whoever may move them, since a draft is filed as it posts. The phone's
 * `MinutesProperties` (`apps/mobile/frapp/minutes/minutes-readers.tsx`).
 *
 * What it says and what a tick does is `useMinutesReadersPicker`
 * (`@repo/hooks/minutes-readers`), which the phone reads too. `saveReaders`
 * is the draft editor's own save; left out, posted minutes change their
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
    <div className="fr:flex fr:flex-wrap fr:gap-2">
      <ReadersPill picker={picker} />
      <FiledIn picker={picker} />
    </div>
  );
}

/** A pill on the ticket that opens a pick. */
function TicketPill({
  track,
  label,
  word,
  lead,
  ...rest
}: Omit<ComponentPropsWithRef<"button">, "children" | "className"> & {
  track: string;
  label: string;
  word: string;
  lead?: ReactNode;
}) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      aria-label={`${label}, ${word}`}
      aria-haspopup="dialog"
      className={cn(
        PILL_CLASS,
        "fr:rounded-full fr:break-words",
        FOCUS_CLASS,
        REACH_CLASS,
      )}
      {...rest}
    >
      <PaperChip
        size="small"
        word={word}
        // With no room for both on the ticket (`OpenedDay`), the words have it.
        lead={
          lead ? (
            <span className="fr:flex fr:shrink-0 fr:@max-ticket-narrow/day:hidden">
              {lead}
            </span>
          ) : undefined
        }
        end={
          <Symbol
            name="expand"
            size="small"
            className="fr:text-paper-ink-light"
          />
        }
      />
    </button>
  );
}

/** What is on the ticket or the page and opens something. */
const PILL_CLASS =
  "fr:flex fr:max-w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:transition-opacity fr:hover:opacity-over fr:active:opacity-pressed fr:data-[state=open]:opacity-pressed";

/** The Readers pill and the list it opens. */
function ReadersPill({ picker }: { picker: MinutesReadersPicker }) {
  const { view, status } = picker;
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={C.permissions}
      trigger={
        <TicketPill
          track="minutes-readers: readers"
          label={C.permissions}
          word={view?.name ?? (status === "error" ? C.cantLoad : C.loading)}
          lead={view ? <AudienceMark open={view.open} onTicket /> : undefined}
        />
      }
    >
      <ReadersList picker={picker} onClose={() => setOpen(false)} />
    </Popover>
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
        <SkeletonLine width="long" />
        <SkeletonLine size="meta" />
      </Skeleton>
    );
  }
  const toggle = async (entry: string) => {
    const failure = await picker.toggle(entry);
    if (failure)
      errorToast({ line: failure, track: "minutes-readers: failure" });
  };
  const folder = view.folder;
  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
          {C.permissions}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {picker.canChange ? C.headingLine : C.headingLineReadOnly}
        </p>
      </div>
      <ul
        aria-label={C.permissions}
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
        {picker.canEditFolder && folder ? (
          <div className="fr:flex fr:shrink-0">
            <LinkButton
              label={C.editFolder}
              size="meta"
              onClick={() => {
                // The minutes stay on screen beside the folder's page.
                onClose();
                router.push(accessPath(folder.id, folder.name));
              }}
            />
          </div>
        ) : null}
      </div>
    </>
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
            track="minutes-readers: group"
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
                <Symbol
                  name="check"
                  size="small"
                  className="fr:text-text-muted"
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
        lead={
          <Symbol
            name="folder"
            size="small"
            className="fr:text-paper-ink-light"
          />
        }
        onClick={() => setMoving(true)}
      />
      <MoveResourceDialog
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
  const [open, setOpen] = useState(false);
  const words = [writtenBy, view?.sentence].filter(Boolean).join(" ");
  if (!words) return null;
  if (!view) return <p className={cn("fr:m-0", FOOT_CLASS)}>{words}</p>;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      label={C.permissions}
      trigger={
        <button
          type="button"
          {...pressAttributes("minutes-readers: foot")}
          aria-haspopup="dialog"
          className={cn(
            PILL_CLASS,
            FOOT_CLASS,
            "fr:self-start fr:rounded-chip",
            FOCUS_CLASS,
            REACH_CLASS,
          )}
        >
          {words}
        </button>
      }
    >
      <p className="fr:m-0 fr:text-label fr:text-text">{view.line}</p>
    </Popover>
  );
}

const FOOT_CLASS = "fr:font-sans fr:text-label fr:text-text-muted";
