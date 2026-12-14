"use client";

import { ChevronRight } from "lucide-react";
import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { DriveSettingsView } from "../resources/drive-settings";
import { Group, Row } from "../ui/row";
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
 * Documents' Tools hold the chapter's Google Drive folder, whose view
 * (`resources/drive-settings.tsx`) Resources also opens for a Documents
 * officer without this page.
 *
 * The phone's page is `apps/mobile/frapp/settings/resources-screen.tsx`.
 */
export function ResourcesPage({ view }: { view?: SettingsPageView }) {
  const opened =
    view === "drive"
      ? { key: "drive", title: WORDS.title, body: <DriveSettingsView /> }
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
        setting="drive-folder"
        title={WORDS.title}
        onOpen={() =>
          open({ key: "drive", title: WORDS.title, body: <DriveSettingsView /> })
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
