"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  DRIVE_ACCESS_WORDS as WORDS,
  type DriveAccessRow,
} from "@repo/hooks/drive-access";
import {
  useDriveAccessReview,
  type DriveAccessReviewModel,
} from "@repo/hooks/use-drive-access";
import { OFFLINE_WORD } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "@repo/ui/web/button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { NothingFound } from "@repo/ui/web/empty-place";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { Group } from "@repo/ui/web/group";
import { Popover } from "@repo/ui/web/popover";
import { ProgressBar } from "@repo/ui/web/progress";
import { RoleDot } from "@repo/ui/web/role-dot";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { SkeletonSection } from "../settings/skeleton-section";
import { TwoColumns } from "../ui/two-columns";

const tell = tellAs("drive-access-review: line");

type Faces = DriveAccessReviewModel["faces"];

/**
 * Who would lose access in Google Drive, who would get it, and who has no
 * Google account, read before an officer turns it on (#6598). `frame` is the
 * page it stands on: Settings' or Resources'. The phone's is
 * `apps/mobile/frapp/settings/drive-access-review.tsx`.
 */
export function DriveAccessReview({
  onDone,
  frame,
}: {
  /** It is on: back to the switch. */
  onDone: () => void;
  /** Draws the page round its main action and its body. */
  frame: (action: ReactNode, body: ReactNode) => ReactNode;
}) {
  const { isOffline } = useNetwork();
  const review = useDriveAccessReview({ tell, onTurnedOn: onDone });
  const { failure, progress, rows, turnOn } = review;
  if (failure) {
    return frame(
      null,
      <ErrorCard
        title={WORDS.failed}
        body={failure.reason}
        onRetry={review.retry}
        retrying={review.retrying}
      />,
    );
  }
  return frame(
    <Button
      label={WORDS.turnOn}
      track="drive-access-review: turn on"
      variant="main"
      pending={turnOn.busy}
      disabled={!turnOn.ready}
      unmet={
        isOffline ? OFFLINE_WORD : (!turnOn.ready && progress.line) || undefined
      }
      onClick={turnOn.press}
    />,
    rows ? (
      <Lists rows={rows} search={review.search} faces={review.faces} />
    ) : (
      <Reading progress={progress} />
    ),
  );
}

/** While Frapp reads who can open each folder. */
function Reading({
  progress,
}: {
  progress: DriveAccessReviewModel["progress"];
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <div className="fr:flex fr:flex-wrap fr:justify-between fr:gap-x-3">
          <span className="fr:text-label fr:font-semibold">
            {WORDS.checking}
          </span>
          <span className="fr:text-meta fr:text-text-muted">
            {progress.line}
          </span>
        </div>
        <ProgressBar share={progress.share} />
      </div>
      <Skeleton label={WORDS.checking}>
        <TwoColumns
          first={<SkeletonSection rows={6} row={ROW} />}
          side={<SkeletonSection rows={6} row={ROW} />}
        />
      </Skeleton>
    </div>
  );
}

const ROW = { size: "base" } as const;

function Lists({
  rows: { losing, getting, noAccount },
  search,
  faces,
}: {
  rows: NonNullable<DriveAccessReviewModel["rows"]>;
  search: DriveAccessReviewModel["search"];
  faces: Faces;
}) {
  const searching = search !== null && search.query.trim() !== "";
  const none = losing.length + getting.length + noAccount.length === 0;
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      {search ? (
        <SearchField
          value={search.query}
          onChange={search.setQuery}
          placeholder={WORDS.search}
        />
      ) : null}
      {searching && none ? (
        <NothingFound
          query={search.query}
          onClear={() => search.setQuery("")}
        />
      ) : (
        <TwoColumns
          first={
            <Section
              title={WORDS.losing}
              counted
              rows={losing}
              faces={faces}
              none={searching ? null : WORDS.nobodyLoses}
            />
          }
          side={
            <>
              <Section
                title={WORDS.getting}
                rows={getting}
                faces={faces}
                none={searching ? null : WORDS.nobodyGets}
              />
              <Section
                title={WORDS.noAccount}
                counted
                rows={noAccount}
                faces={faces}
                none={null}
              />
            </>
          }
        />
      )}
    </div>
  );
}

function Section({
  title,
  counted = false,
  rows,
  faces,
  none,
}: {
  title: string;
  /** How many there are stands beside the title. */
  counted?: boolean;
  rows: readonly DriveAccessRow[];
  faces: Faces;
  /** What it says with nobody in it; null where it is then left out. */
  none: string | null;
}) {
  if (rows.length === 0 && none === null) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={title}
        count={counted && rows.length > 0 ? rows.length : undefined}
      />
      {rows.length > 0 ? (
        <Group aria-label={title}>
          {rows.map((row) => (
            <AccessRow key={row.key} row={row} faces={faces} />
          ))}
        </Group>
      ) : (
        <EmptyLine line={none} />
      )}
    </section>
  );
}

/** Someone, a role or a link: a press opens the folders it stands for. */
function AccessRow({ row, faces }: { row: DriveAccessRow; faces: Faces }) {
  const { title, folders } = row;
  const [open, setOpen] = useState(false);
  const [lead, setLead] = useState<HTMLElement | null>(null);
  const line = lead?.closest<HTMLElement>('[role="listitem"]') ?? null;
  /** A press outside closed it, which leaves the focus where it landed. */
  const left = useRef(false);
  return (
    <>
      <Row
        lead={
          <span ref={setLead} className="fr:flex">
            <Lead row={row} faces={faces} />
          </span>
        }
        title={title}
        meta={row.line}
        wrap="whole"
        value={row.value ?? (folders ? null : undefined)}
        // Beside its folders a name was left a few letters wide.
        trailingFolds={Boolean(row.value)}
        track="drive-access-review: folders"
        onOpen={folders ? () => setOpen(!open) : undefined}
      />
      {folders ? (
        <Popover
          track="drive-access-review: folders"
          open={open}
          onOpenChange={setOpen}
          anchorElement={line}
          align="end"
          focusPanel
          padded={false}
          label={title}
          onInteractOutside={(event) => {
            // A press on its own row is the row's, which closes it.
            if (event.target instanceof Node && line?.contains(event.target)) {
              event.preventDefault();
            } else left.current = true;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!left.current) line?.querySelector("button")?.focus();
            left.current = false;
          }}
        >
          {folders.map((folder) => (
            <Row
              key={folder.id}
              size="compact"
              lead={
                <Symbol
                  name="folder"
                  size="small"
                  className="fr:text-text-muted"
                />
              }
              title={folder.name}
              wrap="whole"
              value={folder.can ?? undefined}
            />
          ))}
        </Popover>
      ) : null}
    </>
  );
}

function Lead({
  row: { lead, title },
  faces,
}: {
  row: DriveAccessRow;
  faces: Faces;
}) {
  if (lead.kind === "role") return <RoleDot color={lead.color} />;
  if (lead.kind === "face") {
    return (
      <Face
        size="small"
        name={title}
        src={faces.avatarFor(lead.userId)}
        tint={faces.avatarTintFor(lead.userId)}
      />
    );
  }
  return (
    <span className="fr:grid fr:size-face-small fr:place-items-center">
      <Symbol name={lead.symbol} size="small" className="fr:text-text-muted" />
    </span>
  );
}
