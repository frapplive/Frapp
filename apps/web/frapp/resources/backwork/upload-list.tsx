"use client";

import { Fragment, useState, type ReactNode } from "react";
import { BACKWORK_UPLOAD_WORDS as W, type BackworkPill } from "@repo/hooks";
import type { BackworkBatch } from "@repo/hooks/backwork-batch";
import { fileKind } from "@repo/hooks/document-library";
import { CONTROL_WORDS, moreLabel } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { FoldLine } from "@repo/ui/web/fold-line";
import { Group } from "@repo/ui/web/group";
import { HoverWord } from "@repo/ui/web/hover-word";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { ProgressBar } from "@repo/ui/web/progress";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Symbol } from "@repo/ui/web/symbol";
import type { WebBackworkFile } from "@/lib/backwork-upload/device";
import { useMeetGate } from "../../ask/meet-dialog";
import { cn } from "../../ui/cn";
import { FileLead } from "../resource-rows";
import { DetailPill, type Upload, type UploadRow } from "./upload-file";

/** A section longer than this shows its first few. */
const FOLDS_PAST = 8;
const SHOWN_FOLDED = 5;

const kindOf = (name: string, contentType: string | null = null) =>
  fileKind({ content_type: contentType, storage_path: name });

/** Each file, under what they all share and the ones that need a person. */
export function UploadList({
  upload,
  batch,
  openId,
  onOpen,
  removal,
}: {
  upload: Upload;
  batch: BackworkBatch<WebBackworkFile>;
  /** The file beside the list, or null where it isn't beside one. */
  openId: string | null;
  onOpen: (id: string) => void;
  removal: (ids: readonly string[]) => MenuEntry;
}) {
  const { state, view, selected, picked } = upload;
  const { progress } = state;
  const rowsOf = (rows: readonly UploadRow[]) =>
    rows.map((row) => (
      <FileRow
        key={row.item.id}
        row={row}
        upload={upload}
        current={row.item.id === openId}
        picked={picked.has(row.item.id)}
        picking={selected.length > 0}
        onOpen={() => onOpen(row.item.id)}
        removal={removal}
      />
    ));
  const many = view.groups.length > 1;
  return (
    <>
      {progress ? <Progress {...progress} /> : null}
      {selected.length > 0 ? (
        <SharedBlock
          title={W.forSelected(selected.length)}
          pills={upload.selectedPills()}
          action={
            <span className="fr:flex fr:items-center fr:gap-1">
              <MoreMenu
                label={CONTROL_WORDS.more}
                size="small"
                entries={[removal(selected.map(({ id }) => id))]}
              />
              <IconButton
                symbol="close"
                size="small"
                label={W.clearSelected}
                onClick={upload.clearPicked}
              />
            </span>
          }
        />
      ) : null}
      {/* The picked ones' own block stands in for the one over every file. */}
      {many || selected.length > 0 || view.total === 0 ? null : (
        <SharedBlock title={W.forAll} pills={upload.shared(view.order)} />
      )}
      {upload.canSort ? <SortButton onSort={() => batch.sortAgain()} /> : null}
      {view.check.length > 0 ? (
        <Section
          heading={W.checkThese}
          rows={view.check}
          draw={rowsOf}
          upload={upload}
          warn
        />
      ) : null}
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
            <Section
              key={key}
              heading={heading}
              rows={rows}
              draw={rowsOf}
              upload={upload}
            />
          ))}
        </Fragment>
      ))}
      <NotAdded upload={upload} batch={batch} />
    </>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div
      role="status"
      className="fr:flex fr:shrink-0 fr:items-center fr:gap-3 fr:text-label fr:text-text-muted"
    >
      <span className="fr:flex-1">
        <ProgressBar share={done / total} tone="frapp" />
      </span>
      <span className="fr:tabular-nums">{W.progress(done, total)}</span>
    </div>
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
    <section
      aria-label={title}
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-2.5 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3"
    >
      <SectionHeader title={title} size="title" count={count} action={action} />
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        {pills.map((pill) => (
          <DetailPill key={pill.detail} pill={pill} />
        ))}
      </div>
    </section>
  );
}

/** Where Frapp Intelligence hasn't sorted them: it waits for a yes, or failed. */
function SortButton({ onSort }: { onSort: () => void }) {
  const { ensureConsent, consentDialog } = useMeetGate();
  return (
    <div className="fr:shrink-0">
      <Button
        label={W.sort}
        variant="accent"
        symbol="suggested"
        size="small"
        onClick={() =>
          void ensureConsent().then((yes) => {
            if (yes) onSort();
          })
        }
      />
      {consentDialog}
    </div>
  );
}

function Section({
  heading,
  rows,
  draw,
  upload,
  warn = false,
}: {
  heading: string;
  rows: readonly UploadRow[];
  draw: (rows: readonly UploadRow[]) => ReactNode;
  upload: Upload;
  warn?: boolean;
}) {
  const [folded, setFolded] = useState(false);
  const [all, setAll] = useState(false);
  const ids = rows.map(({ item }) => item.id);
  const long = rows.length > FOLDS_PAST;
  return (
    <section
      aria-label={heading}
      className="fr:group/section fr:flex fr:shrink-0 fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={heading}
        count={rows.length}
        countTone={warn ? "warn" : undefined}
        folded={folded}
        onFoldedChange={setFolded}
        action={
          <span
            className={cn(
              "fr:focus-within:opacity-shown fr:group-hover/section:opacity-shown fr:pointer-coarse:opacity-shown",
              upload.selected.length === 0 && "fr:opacity-hidden",
            )}
          >
            <Checkbox
              track="Select all"
              checked={ids.every((id) => upload.picked.has(id))}
              onCheckedChange={(on) => upload.pick(ids, on)}
            >
              <span className="fr:sr-only">{W.selectAll(heading)}</span>
            </Checkbox>
          </span>
        }
      />
      {folded ? null : (
        <Group>
          {draw(long && !all ? rows.slice(0, SHOWN_FOLDED) : rows)}
          {long ? (
            <FoldLine
              label={all ? W.showFewer : W.showMore(rows.length - SHOWN_FOLDED)}
              track="Show more files"
              open={all}
              onPress={() => setAll(!all)}
            />
          ) : null}
        </Group>
      )}
    </section>
  );
}

function FileRow({
  row,
  upload,
  current,
  picked,
  picking,
  onOpen,
  removal,
}: {
  row: UploadRow;
  upload: Upload;
  current: boolean;
  picked: boolean;
  /** Some file is picked, so every row shows its box. */
  picking: boolean;
  onOpen: () => void;
  removal: (ids: readonly string[]) => MenuEntry;
}) {
  const { item, title, doubts, page, notes, covered } = row;
  const { id, file } = item;
  return (
    <Row
      size="compact"
      title={title}
      track="Backwork upload file"
      current={current}
      onOpen={onOpen}
      meta={item.refusal ?? undefined}
      metaTone="bad"
      menu={[removal([id])]}
      menuLabel={moreLabel(title)}
      lead={
        // The box lies over the tile, so a finger picks by pressing the tile.
        <span className="fr:group/lead fr:relative fr:z-sticky fr:flex fr:items-center">
          <span
            className={cn(
              "fr:transition-opacity",
              picking
                ? "fr:opacity-hidden"
                : "fr:group-hover/lead:opacity-hidden fr:group-focus-within/lead:opacity-hidden",
            )}
          >
            <FileLead kind={kindOf(file.name, file.contentType)} />
          </span>
          <span
            className={cn(
              "fr:absolute fr:inset-0 fr:flex fr:items-center fr:justify-center fr:transition-opacity fr:group-hover/lead:opacity-shown fr:group-focus-within/lead:opacity-shown",
              picking ? "fr:opacity-shown" : "fr:opacity-hidden",
            )}
          >
            <Checkbox
              track="Select file"
              checked={picked}
              onCheckedChange={(on) => upload.pick([id], on)}
            >
              <span className="fr:sr-only">{W.select(title)}</span>
            </Checkbox>
          </span>
        </span>
      }
      under={
        doubts.length > 0 || page ? (
          <span className="fr:relative fr:z-sticky fr:flex fr:flex-wrap fr:items-center fr:gap-2">
            {doubts.map(({ detail, value }) => (
              <DetailPill
                key={detail}
                pill={upload.filePill(item, detail, value ?? undefined)}
              />
            ))}
            {page ? (
              <Button
                label={W.check(item.lookAt)}
                track="Check page"
                size="small"
                onClick={onOpen}
              />
            ) : null}
          </span>
        ) : undefined
      }
      trailing={
        <>
          {notes.length > 0 ? (
            <span className="fr:text-label fr:text-text-muted">
              {notes.join(" · ")}
            </span>
          ) : null}
          {covered === null ? null : (
            <HoverWord word={item.covering ? W.covering : W.covered(covered)}>
              <span
                role="img"
                aria-label={item.covering ? W.covering : W.covered(covered)}
                className="fr:flex fr:text-text-muted"
              >
                <Symbol name="hide" size="regular" />
              </span>
            </HoverWord>
          )}
        </>
      }
    />
  );
}

/** What didn't go in, folded: each with why, and a way to try it again. */
function NotAdded({
  upload,
  batch,
}: {
  upload: Upload;
  batch: BackworkBatch<WebBackworkFile>;
}) {
  const [open, setOpen] = useState(false);
  const { notAdded } = upload.view;
  if (notAdded.length === 0) return null;
  return (
    <div className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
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
              size="compact"
              title={name}
              meta={reason}
              lead={<FileLead kind={kindOf(name)} />}
              trailing={
                <span className="fr:flex fr:items-center fr:gap-1">
                  {retryable ? (
                    <IconButton
                      symbol="retry"
                      size="small"
                      label={`${W.tryAgain}: ${name}`}
                      word={W.tryAgain}
                      track="Try file again"
                      onClick={() => batch.retry(id)}
                    />
                  ) : null}
                  <IconButton
                    symbol="close"
                    size="small"
                    label={`${W.remove}: ${name}`}
                    word={W.remove}
                    track="Remove file"
                    onClick={() => batch.remove(id)}
                  />
                </span>
              }
            />
          ))}
        </Group>
      ) : null}
    </div>
  );
}
