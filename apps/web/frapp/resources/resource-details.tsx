"use client";

import {
  RESOURCES_WORDS,
  resourceDetails,
  useNowDate,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesIndex,
} from "@repo/hooks";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * A file's Details (R4Menus' row; no board draws it). Its facts in a short
 * dialog, as Google Drive's, Dropbox's and Notion's file details list them:
 * label and answer, one to a line. Nothing here is changed; each change is
 * its own row on the menu.
 */
export function ResourceDetails({
  doc,
  index,
  audience,
  onClose,
}: {
  doc: ResourceDocumentRow | null;
  index: ResourcesIndex | null;
  audience: ResourcesData["audience"];
  onClose: () => void;
}) {
  const now = useNowDate();
  const lines =
    doc && index ? resourceDetails(doc, index, { now, audience }) : [];
  return (
    <Dialog
      track="resource-details: doc title"
      open={doc !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={doc?.title ?? RESOURCES_WORDS.details}
      actions={
        <Button size="small" onClick={onClose}>
          {RESOURCES_WORDS.close}
        </Button>
      }
    >
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-2 fr:text-label">
        {lines.map((line) => (
          <div key={line.label} className="fr:flex fr:items-baseline fr:gap-5">
            <dt className="fr:shrink-0 fr:text-text-muted">{line.label}</dt>
            <dd className="fr:m-0 fr:ml-auto fr:min-w-0 fr:truncate fr:text-right fr:text-text">
              {line.value}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
