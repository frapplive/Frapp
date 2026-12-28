"use client";

import type { ReactNode } from "react";
import {
  RESOURCES_WORDS,
  useResourcesData,
  type ResourceDocumentRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { FileFacts } from "./file-facts";

/**
 * A file's Details (R4Menus' row). Its facts in a short dialog, as Google
 * Drive's, Dropbox's and Notion's file details list them: label and answer,
 * one to a line, then who can see it by name. Nothing here is changed; each
 * change is its own row on the menu. The open file says the same under its
 * name (`resource-file.tsx`).
 */
export function ResourceDetails({
  doc,
  index,
  onClose,
}: {
  doc: ResourceDocumentRow | null;
  index: ResourcesIndex | null;
  onClose: () => void;
}) {
  return (
    <DetailsDialog
      open={doc !== null}
      title={doc?.title ?? RESOURCES_WORDS.details}
      onClose={onClose}
    >
      {doc && index ? (
        <FileFacts doc={doc} index={index} onLeave={onClose} />
      ) : null}
    </DetailsDialog>
  );
}

/**
 * The same Details for a file named somewhere else (an event's attachment):
 * the library is read once it is open, never with the page.
 */
export function FileDetails({
  id,
  title,
  onClose,
}: {
  id: string;
  title: string;
  onClose: () => void;
}) {
  const data = useResourcesData();
  const doc = data.index?.documents.find((row) => row.id === id) ?? null;
  return (
    <DetailsDialog open title={doc?.title ?? title} onClose={onClose}>
      {data.failed ? (
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
      ) : !data.index ? (
        <Skeleton
          label={RESOURCES_WORDS.loadingDetails}
          className="fr:flex fr:flex-col fr:gap-4"
        >
          <SkeletonLine width="long" />
          <SkeletonLine width="medium" />
          <SkeletonLine width="long" />
        </Skeleton>
      ) : doc ? (
        <FileFacts doc={doc} index={data.index} onLeave={onClose} />
      ) : (
        <EmptyLine line={RESOURCES_WORDS.noSuchFile} />
      )}
    </DetailsDialog>
  );
}

function DetailsDialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      track="resource-details: doc title"
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={title}
      actions={
        <Button label={RESOURCES_WORDS.close} size="small" onClick={onClose} />
      }
    >
      {children}
    </Dialog>
  );
}
