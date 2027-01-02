"use client";

import { useState } from "react";
import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  useResourcesData,
} from "@repo/hooks";
import { DRIVE_ACCESS_WORDS } from "@repo/hooks/drive-access";
import { useDriveAccessSwitch } from "@repo/hooks/use-drive-access";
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
import { LockedHere } from "@repo/ui/web/locked";
import { useRouter } from "@repo/ui/web/page-move";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { DriveAccessReview } from "./drive-access-review";
import { ConnectDriveDialog, ShareAddress } from "./drive-connect";
import { accessPath, drivePanelPath } from "./resource-paths";
import { useDocumentsOpen } from "./resources-open";

const tell = tellAs("drive-settings: line");

/**
 * The chapter's Google Drive folder (3F8, #7450; 3C13, #7505): its state,
 * Connect while none is (Google's picker first, `drive-connect.tsx`), who
 * sees its files, Open in Google Drive, and the folder's "..." holding Open
 * in Google Drive and, last and rare, Disconnect, which asks first (#7900:
 * a rare action is never a loud button on the page). Its last row is the
 * switch that makes who can open the folder in Drive follow Frapp (#6598).
 *
 * Drawn in Settings › Chapter › Resources (`settings/resources-page.tsx`,
 * `?view=drive`) and over Resources (`?panel=drive`, `DriveRecord`) for a
 * Documents officer without the chapter's config permissions. Its
 * Permissions row opens the connected folder's own (3C9), the
 * place today's page set it too. The phone's twin is
 * `apps/mobile/frapp/settings/resources-screen.tsx` `DriveScreen`.
 */
export function DriveSettingsView({
  onReview,
}: {
  /** Opens who would lose and get access in Drive. */
  onReview: () => void;
}) {
  const { isOffline } = useNetwork();
  const drive = useDriveSettings({ tell, withRootFolder: true });
  const access = useDriveAccessSwitch({ tell, onReview });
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
  const email = drive.status.data?.service_account_email;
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
        {access.shown ? (
          <Row
            title={DRIVE_ACCESS_WORDS.follow}
            meta={access.line}
            metaTone={access.warns ? "warn" : undefined}
            wrap="whole"
            trailing={
              // A chat only chapter can't change this page, but it can still
              // turn this off.
              <LockedHere value={null}>
                <Switch
                  label={DRIVE_ACCESS_WORDS.follow}
                  checked={access.on}
                  disabled={access.busy || isOffline}
                  onCheckedChange={access.flip}
                />
              </LockedHere>
            }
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
        track="drive-settings: make Frapp an Editor"
        open={access.askingForEditor}
        onOpenChange={(open) => (open ? undefined : access.stopAsking())}
        title={DRIVE_ACCESS_WORDS.editorTitle}
        line={DRIVE_ACCESS_WORDS.editorLine}
        actions={
          <>
            <ButtonLink
              label={WORDS.openFolder}
              symbol="opens"
              href={connection.folder_url}
              target="_blank"
              rel="noopener noreferrer"
            />
            <Button
              label={DRIVE_ACCESS_WORDS.checkAgain}
              variant="main"
              pending={access.busy}
              unmet={isOffline ? OFFLINE_WORD : undefined}
              onClick={access.checkAgain}
            />
          </>
        }
      >
        {email ? <ShareAddress email={email} /> : null}
      </Dialog>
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

/** Whether the viewer manages the documents. Someone who doesn't leaves it. */
function useManages(): boolean {
  const { manages } = useResourcesData().viewer;
  useLeaveUnopened(!manages);
  return manages;
}

function OpenDrive() {
  const router = useRouter();
  if (!useManages()) return <OpeningForm heading={WORDS.title} />;
  return (
    <Pane aria-label={WORDS.title}>
      <PaneHeader title={WORDS.title} compact />
      <PaneBody className="fr:gap-4">
        <DriveSettingsView
          onReview={() => router.push(drivePanelPath("driveAccess"))}
        />
      </PaneBody>
    </Pane>
  );
}

/**
 * Who would lose and get access in Drive (`?panel=drive-access`), opened from
 * its settings, which it goes back to.
 */
export function DriveAccessRecord() {
  return useDocumentsOpen() ? (
    <OpenDriveAccess />
  ) : (
    <OpeningForm heading={DRIVE_ACCESS_WORDS.review} />
  );
}

function OpenDriveAccess() {
  const { finish } = useAddress();
  if (!useManages()) {
    return <OpeningForm heading={DRIVE_ACCESS_WORDS.review} />;
  }
  return (
    <DriveAccessReview
      onDone={() => finish()}
      frame={(action, body) => (
        <Pane aria-label={DRIVE_ACCESS_WORDS.review}>
          <PaneHeader
            title={DRIVE_ACCESS_WORDS.review}
            action={action}
            compact
          />
          <PaneBody>{body}</PaneBody>
        </Pane>
      )}
    />
  );
}
