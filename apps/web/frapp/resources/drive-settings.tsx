"use client";

import { useState } from "react";
import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  useResourcesData,
} from "@repo/hooks";
import { CONTROL_WORDS, OFFLINE_WORD, moreLabel } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { MoreMenu } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { ConnectDriveDialog } from "./drive-connect";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { accessPath } from "./resource-paths";
import { useDocumentsOpen } from "./resources-open";

const tell = tellAs("drive-settings: line");

/**
 * The chapter's Google Drive folder (3F8, #7450; 3C13, #7505): its state,
 * Connect while none is (Google's picker first, `drive-connect.tsx`), who
 * sees its files, Open in Google Drive, and the folder's "..." holding Open
 * in Google Drive and, last and rare, Disconnect, which asks first (#7900:
 * a rare action is never a loud button on the page).
 *
 * Drawn in Settings › Chapter › Resources (`settings/resources-page.tsx`,
 * `?view=drive`) and over Resources (`?panel=drive`, `DriveRecord`) for a
 * Documents officer without the chapter's config permissions. Its
 * Permissions row opens the connected folder's own (3C9), the
 * place today's page set it too. The phone's twin is
 * `apps/mobile/frapp/settings/resources-screen.tsx` `DriveScreen`.
 */
export function DriveSettingsView() {
  const { isOffline } = useNetwork();
  const drive = useDriveSettings({ tell, withRootFolder: true });
  const [connecting, setConnecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const line = (words: string) => (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{words}</p>
  );

  if (drive.status.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  if (drive.status.isError) {
    return (
      <ErrorCard
        title={WORDS.failed}
        error={drive.status.error}
        onRetry={() => void drive.status.refetch()}
        retrying={drive.status.isFetching}
      />
    );
  }
  if (!drive.available) return line(WORDS.unavailable);

  const connection = drive.connection;
  if (!connection && !drive.canConnect) return line(WORDS.notConnected);
  if (!connection) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-3">
        <div>
          <Button
            label={WORDS.connect}
            variant="main"
            onClick={() => setConnecting(true)}
            unmet={isOffline ? OFFLINE_WORD : undefined}
          />
        </div>
        <ConnectDriveDialog
          open={connecting}
          onClose={() => setConnecting(false)}
        />
      </div>
    );
  }

  const root = drive.rootFolder;
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <Group>
        <Row
          title={connection.folder_name}
          meta={drive.stateLine}
          trailing={
            <MoreMenu
              label={moreLabel(connection.folder_name)}
              entries={[
                {
                  label: WORDS.openFolder,
                  icon: "drive",
                  opens: true,
                  onSelect: () =>
                    window.open(
                      connection.folder_url,
                      "_blank",
                      "noopener,noreferrer",
                    ),
                },
                "separator",
                {
                  label: WORDS.disconnect,
                  icon: "disconnect",
                  danger: true,
                  disabled: isOffline,
                  detail: isOffline ? WORDS.offline : undefined,
                  onSelect: () => setConfirming(true),
                },
              ]}
            />
          }
        />
        {/* Until the first pass has made the folder, there is nothing to set. */}
        {root ? (
          <Row
            title={WORDS.access}
            href={accessPath(root.id, root.name)}
            trailing={<RowArrow />}
          />
        ) : null}
      </Group>
      <div className="fr:flex fr:flex-wrap fr:gap-2">
        <ButtonLink
          label={WORDS.openFolder}
          symbol="opens"
          href={connection.folder_url}
          target="_blank"
          rel="noopener noreferrer"
        />
      </div>
      <Dialog
        track="drive-settings: disconnect title"
        open={confirming}
        onOpenChange={setConfirming}
        title={WORDS.disconnectTitle(connection.folder_name)}
        line={WORDS.disconnectLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onClick={() => setConfirming(false)}
            />
            <Button
              label={WORDS.disconnect}
              variant="danger"
              pending={drive.disconnecting}
              onClick={() =>
                void drive.disconnect().then(() => setConfirming(false))
              }
            />
          </>
        }
      />
    </div>
  );
}

/** Drive's settings over Resources (`?panel=drive`), for whoever manages the documents. */
export function DriveRecord() {
  return useDocumentsOpen() ? (
    <OpenDrive />
  ) : (
    <OpeningForm heading={WORDS.title} />
  );
}

function OpenDrive() {
  const { manages } = useResourcesData().viewer;
  useLeaveUnopened(!manages);
  if (!manages) return <OpeningForm heading={WORDS.title} />;
  return (
    <Pane aria-label={WORDS.title}>
      <PaneHeader title={WORDS.title} compact />
      <PaneBody className="fr:gap-4">
        <DriveSettingsView />
      </PaneBody>
    </Pane>
  );
}
