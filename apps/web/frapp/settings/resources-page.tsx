"use client";

import { ArrowUpRight, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { ConnectDriveDialog } from "../resources/drive-status";
import { todaysPage } from "../resources/resource-paths";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Group, Row } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type OpenFeatureView,
} from "./feature-page";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Resources (3F8, #7450; R12Chapter, R12Map): two
 * tabs, Documents and Backwork, each with its module's switch and Who can.
 * Documents' Tools hold the chapter's Google Drive folder.
 *
 * The phone's page is `apps/mobile/frapp/settings/resources-screen.tsx`.
 */
export function ResourcesPage({ view }: { view?: SettingsPageView }) {
  const opened =
    view === "drive"
      ? { key: "drive", title: WORDS.title, body: <DriveView /> }
      : undefined;
  return <FeaturePage id="resources" parts={resourcesParts} opened={opened} />;
}

function tell(line: string) {
  toast({ line });
}

function resourcesParts(
  tab: FeatureTab,
  open: OpenFeatureView,
): FeatureTabParts {
  if (tab.id !== "documents") return {};
  return { tools: <DriveRow open={open} /> };
}

function DriveRow({ open }: { open: OpenFeatureView }) {
  const drive = useDriveSettings({ tell });
  if (!drive.manages) return null;
  return (
    <Group>
      <Row
        title={WORDS.title}
        onOpen={() =>
          open({ key: "drive", title: WORDS.title, body: <DriveView /> })
        }
        trailing={
          <>
            {drive.value ? <RowValue>{drive.value}</RowValue> : null}
            <ChevronRight
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-faint"
            />
          </>
        }
      />
    </Group>
  );
}

/** The folder, its state, and Connect or Disconnect. */
function DriveView() {
  const { isOffline } = useNetwork();
  const drive = useDriveSettings({ tell });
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
  if (!connection) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-3">
        {line(WORDS.line)}
        <div>
          <Button
            variant="main"
            onClick={() => setConnecting(true)}
            unmet={isOffline ? WORDS.offline : undefined}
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

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {line(WORDS.line)}
      <Group>
        <Row title={connection.folder_name} meta={drive.stateLine} />
        <Row
          title={WORDS.access}
          meta={WORDS.accessLine}
          href={todaysPage("/documents")}
          trailing={
            <ChevronRight
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-faint"
            />
          }
        />
      </Group>
      <div className="fr:flex fr:flex-wrap fr:gap-2">
        <Button asChild>
          <a
            href={connection.folder_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {WORDS.openFolder}
            <ArrowUpRight aria-hidden="true" />
          </a>
        </Button>
        <Button
          variant="danger"
          onClick={() => setConfirming(true)}
          unmet={isOffline ? WORDS.offline : undefined}
        >
          {WORDS.disconnect}
        </Button>
      </div>
      <Dialog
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
