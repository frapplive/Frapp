"use client";

import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { DOCUMENT_TYPES_WORDS } from "@repo/hooks/document-types-settings";
import { DriveSettingsView } from "../resources/drive-settings";
import { Group, Row } from "../ui/row";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type OpenFeatureView,
} from "./feature-page";
import { DocumentTypesRow, DocumentTypesView } from "./document-types";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Resources (3F8, #7450; R12Chapter, R12Map): two
 * tabs, Documents and Backwork, each with its module's switch and Who can.
 * Documents' Tools hold the chapter's document types (#7900) and its
 * Google Drive folder, whose view
 * (`resources/drive-settings.tsx`) Resources also opens for a Documents
 * officer without this page.
 *
 * The phone's page is `apps/mobile/frapp/settings/resources-screen.tsx`.
 */
export function ResourcesPage({ view }: { view?: SettingsPageView }) {
  const opened =
    view === "drive"
      ? { key: "drive", title: WORDS.title, body: <DriveSettingsView /> }
      : view === "document-types"
        ? documentTypesView
        : undefined;
  return <FeaturePage id="resources" parts={resourcesParts} opened={opened} />;
}

function tell(line: string) {
  toast({ line, track: "resources-page: line" });
}

function resourcesParts(
  tab: FeatureTab,
  open: OpenFeatureView,
): FeatureTabParts {
  if (tab.id !== "documents") return {};
  return {
    tools: (
      <Group>
        <DocumentTypesRow onOpen={() => open(documentTypesView)} />
        <DriveRow open={open} />
      </Group>
    ),
  };
}

const documentTypesView = {
  key: "document-types",
  title: DOCUMENT_TYPES_WORDS.title,
  body: <DocumentTypesView />,
};

function DriveRow({ open }: { open: OpenFeatureView }) {
  const drive = useDriveSettings({ tell });
  if (!drive.manages) return null;
  return (
    <Row
      setting="drive-folder"
      title={WORDS.title}
      onOpen={() =>
        open({ key: "drive", title: WORDS.title, body: <DriveSettingsView /> })
      }
      trailing={
        <>
          {drive.value ? <RowValue>{drive.value}</RowValue> : null}
          <S.open
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}
