"use client";

import { useState } from "react";
import {
  DRIVE_STATUS_WORDS,
  mayUploadDocuments,
  useGoogleDriveStatus,
  type ResourceViewer,
} from "@repo/hooks";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { ConnectDriveDialog } from "./drive-connect";
import { uploadPath } from "./resource-paths";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * Resources with nothing in it yet: its empty place, with Upload for whoever
 * may add files, and Connect Google Drive beside it for whoever runs the
 * documents, where this server offers it (`driveFolderShown`). New folder is
 * in the plus beside Files, over it.
 */
export function ResourcesEmpty({ viewer }: { viewer: ResourceViewer }) {
  const router = useRouter();
  const [connecting, setConnecting] = useState(false);
  const mayConnect = viewer.manages && !viewer.readOnly;
  const drive = useGoogleDriveStatus({ enabled: mayConnect });
  return (
    <>
      <EmptyPlace
        place="documents"
        onAdd={
          mayUploadDocuments(viewer)
            ? () => router.push(uploadPath(null))
            : undefined
        }
        also={
          mayConnect && drive.data?.available === true ? (
            <Button
              label={DRIVE_STATUS_WORDS.connectTitle}
              onClick={() => setConnecting(true)}
            />
          ) : undefined
        }
      />
      <ConnectDriveDialog
        open={connecting}
        onClose={() => setConnecting(false)}
      />
    </>
  );
}
