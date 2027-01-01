import { useState } from "react";
import { router } from "expo-router";
import {
  DRIVE_STATUS_WORDS,
  mayUploadDocuments,
  useGoogleDriveStatus,
  type ResourceViewer,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { resourceUploadPath } from "../shell/places";
import { Button } from "@repo/ui/phone/button";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { ConnectDriveDialog } from "./drive-status";

/**
 * Resources with nothing in it yet: its empty place, with Upload for whoever
 * may add files, and Connect Google Drive beside it for whoever runs the
 * documents, where this server offers it (`driveFolderShown`). New folder is
 * in the plus beside Files, over it.
 */
export function ResourcesEmpty({ viewer }: { viewer: ResourceViewer }) {
  const [connecting, setConnecting] = useState(false);
  const mayConnect = viewer.manages && !viewer.readOnly;
  const drive = useGoogleDriveStatus({ enabled: mayConnect });
  return (
    <>
      <EmptyPlace
        place="documents"
        onAdd={
          mayUploadDocuments(viewer)
            ? () => router.push(asRoute(resourceUploadPath(null)))
            : undefined
        }
        also={
          mayConnect && drive.data?.available === true ? (
            <Button
              label={DRIVE_STATUS_WORDS.connectTitle}
              onPress={() => setConnecting(true)}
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
