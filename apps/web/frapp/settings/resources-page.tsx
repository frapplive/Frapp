"use client";

import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { DOCUMENT_TYPES_WORDS } from "@repo/hooks/document-types-settings";
import { DRIVE_ACCESS_WORDS } from "@repo/hooks/drive-access";
import { closeToAddress, pushAddressHref } from "@/lib/address/address";
import { DriveAccessReview } from "../resources/drive-access-review";
import { DriveSettingsView } from "../resources/drive-settings";
import { driveSettingsPath } from "../resources/resource-paths";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { tellAs } from "@repo/ui/web/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type FeatureView,
  type OpenFeatureView,
} from "./feature-page";
import { DocumentTypesRow, DocumentTypesView } from "./document-types";
import { ViewHead } from "./roles-parts";

/**
 * Settings › Chapter › Resources (3F8, #7450; R12Chapter, R12Map): two
 * tabs, Documents and Backwork, each with its module's switch and Permissions.
 * Documents' Tools hold the chapter's document types (#7900) and its
 * Google Drive folder, whose view
 * (`resources/drive-settings.tsx`) Resources also opens for a Documents
 * officer without this page. Drive and the review opened from it (#6598) each
 * have an address, so Back goes from one to the other.
 *
 * The phone's page is `apps/mobile/frapp/settings/resources-screen.tsx`.
 */
export function ResourcesPage({ view }: { view?: SettingsPageView }) {
  return (
    <FeaturePage
      id="resources"
      parts={resourcesParts}
      opened={view && OPENED[view]}
    />
  );
}

const tell = tellAs("resources-page: line");

function resourcesParts(
  tab: FeatureTab,
  open: OpenFeatureView,
): FeatureTabParts {
  if (tab.id !== "documents") return {};
  return {
    tools: (
      <Group>
        <DocumentTypesRow onOpen={() => open(documentTypesView)} />
        <DriveRow />
      </Group>
    ),
  };
}

const documentTypesView = {
  key: "document-types",
  title: DOCUMENT_TYPES_WORDS.title,
  body: <DocumentTypesView />,
};

const backToDrive = () => closeToAddress(driveSettingsPath("drive"));

/** The views an address opens straight to. */
const OPENED: Partial<Record<SettingsPageView, FeatureView>> = {
  "document-types": documentTypesView,
  drive: {
    key: "drive",
    title: WORDS.title,
    body: (
      <DriveSettingsView
        onReview={() => pushAddressHref(driveSettingsPath("drive-access"))}
      />
    ),
    onBack: () => closeToAddress(driveSettingsPath()),
  },
  "drive-access": {
    key: "drive-access",
    title: DRIVE_ACCESS_WORDS.review,
    body: (
      <DriveAccessReview
        onDone={backToDrive}
        frame={(action, body) => (
          <div className="fr:flex fr:flex-col fr:gap-6">
            <ViewHead
              backTo={WORDS.title}
              onBack={backToDrive}
              title={DRIVE_ACCESS_WORDS.review}
              action={action}
            />
            {body}
          </div>
        )}
      />
    ),
    whole: true,
  },
};

function DriveRow() {
  const drive = useDriveSettings({ tell });
  if (!drive.manages) return null;
  return (
    <Row
      setting="drive-folder"
      title={WORDS.title}
      onOpen={() => pushAddressHref(driveSettingsPath("drive"))}
      value={drive.value}
    />
  );
}
