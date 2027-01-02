"use client";

import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { DOCUMENT_TYPES_WORDS } from "@repo/hooks/document-types-settings";
import { DriveSettingsView } from "../resources/drive-settings";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { tellAs } from "@repo/ui/web/toast";
import { FeaturePage, type FeatureTabParts } from "./feature-page";
import type { OpenLevel } from "./use-levels";
import { DocumentTypesRow, DocumentTypesView } from "./document-types";

/**
 * Settings › Chapter › Resources (3F8, #7450; R12Chapter, R12Map): two
 * tabs, Documents and Backwork, each with its module's switch and Permissions.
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
      ? { title: WORDS.title, body: <DriveSettingsView /> }
      : view === "document-types"
        ? { title: DOCUMENT_TYPES_WORDS.title, body: <DocumentTypesView /> }
        : undefined;
  return <FeaturePage id="resources" parts={resourcesParts} opened={opened} />;
}

const tell = tellAs("resources-page: line");

function resourcesParts(tab: FeatureTab, open: OpenLevel): FeatureTabParts {
  if (tab.id !== "documents") return {};
  return {
    tools: (
      <Group>
        <DocumentTypesRow onOpen={() => open("document-types")} />
        <DriveRow onOpen={() => open("drive")} />
      </Group>
    ),
  };
}

function DriveRow({ onOpen }: { onOpen: () => void }) {
  const drive = useDriveSettings({ tell });
  if (!drive.manages) return null;
  return (
    <Row
      setting="drive-folder"
      title={WORDS.title}
      onOpen={onOpen}
      value={drive.value}
    />
  );
}
