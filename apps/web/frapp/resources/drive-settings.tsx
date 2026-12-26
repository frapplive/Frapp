"use client";

import { useState } from "react";
import {
  DRIVE_SETTINGS_WORDS as WORDS,
  RESOURCES_WORDS,
  useDriveSettings,
} from "@repo/hooks";
import { CONTROL_WORDS, OFFLINE_WORD, moreLabel } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { MoreMenu } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { ConnectDriveDialog } from "./drive-connect";
import { accessPath } from "./resource-paths";

const tell = tellAs("drive-settings: line");

/**
 * The chapter's Google Drive folder (3F8, #7450; 3C13, #7505): its state,
 * Connect while none is (Google's picker first, `drive-connect.tsx`), who
 * sees its files, Open in Google Drive, and the folder's "..." holding Open
 * in Google Drive and, last and rare, Disconnect, which asks first (#7900:
 * a rare action is never a loud button on the page).
 *
 * Drawn in Settings › Chapter › Resources (`settings/resources-page.tsx`,
 * `?view=drive`) and over Resources (`?panel=drive`, `DrivePane`) for a
 * Documents officer without the chapter's config permissions. Who sees its
 * files opens the connected folder's own Who can see and edit (3C9), the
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
            variant="main"
            onClick={() => setConnecting(true)}
            unmet={isOffline ? OFFLINE_WORD : undefined}
          >
            {WORDS.connect}
          </Button>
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
                  icon: <S.drive />,
                  trailing: <S.opens aria-hidden />,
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
                  icon: <S.disconnect />,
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
            meta={WORDS.accessLine}
            href={accessPath(root.id, root.name)}
            trailing={
              <S.open
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-faint"
              />
            }
          />
        ) : null}
      </Group>
      <div className="fr:flex fr:flex-wrap fr:gap-2">
        <Button asChild>
          <a
            href={connection.folder_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {WORDS.openFolder}
            <S.opens aria-hidden="true" />
          </a>
        </Button>
      </div>
      <Dialog
        track="drive-settings: disconnect title"
        open={confirming}
        onOpenChange={setConfirming}
        title={WORDS.disconnectTitle(connection.folder_name)}
        line={WORDS.disconnectLine}
        actions={
          <>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              pending={drive.disconnecting}
              onClick={() =>
                void drive.disconnect().then(() => setConfirming(false))
              }
            >
              {WORDS.disconnect}
            </Button>
          </>
        }
      />
    </div>
  );
}

/** Drive's settings in place of the Resources pane (`?panel=drive`). */
export function DrivePane({ onBack }: { onBack: () => void }) {
  return (
    <Pane aria-label={WORDS.title}>
      <PaneHeader
        title={WORDS.title}
        back={{ to: RESOURCES_WORDS.resources, onBack }}
        compact
      />
      <PaneBody className="fr:gap-4">
        <DriveSettingsView />
      </PaneBody>
    </Pane>
  );
}
