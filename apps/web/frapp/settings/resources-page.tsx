"use client";

import {
  DRIVE_SETTINGS_WORDS as WORDS,
  useDriveSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { DOCUMENT_TYPES_WORDS } from "@repo/hooks/document-types-settings";
import { DRIVE_ACCESS_WORDS } from "@repo/hooks/drive-access";
import { DriveAccessReview } from "../resources/drive-access-review";
import { DriveSettingsView } from "../resources/drive-settings";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { tellAs } from "@repo/ui/web/toast";
import {
  FeaturePage,
  useFeatureViewBack,
  type FeatureTabParts,
  type FeatureView,
} from "./feature-page";
import { useLevels, type OpenLevel } from "./use-levels";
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

/** What its addresses open inside it. */
const OPENED: Partial<Record<SettingsPageView, FeatureView>> = {
  "document-types": {
    title: DOCUMENT_TYPES_WORDS.title,
    body: <DocumentTypesView />,
  },
  drive: { title: WORDS.title, body: <DriveView /> },
  "drive-access": {
    title: DRIVE_ACCESS_WORDS.review,
    body: <DriveAccessView />,
    under: { title: WORDS.title, level: { view: "drive" } },
    whole: true,
  },
};

function DriveView() {
  const { open } = useLevels();
  return <DriveSettingsView onReview={() => open("drive-access")} />;
}

/** Who would lose and get access in Drive, opened from Drive's view. */
function DriveAccessView() {
  const back = useFeatureViewBack();
  return (
    <DriveAccessReview
      onDone={back.onBack}
      frame={(action, body) => (
        <div className="fr:flex fr:flex-col fr:gap-6">
          <ViewHead
            backTo={back.to}
            onBack={back.onBack}
            title={DRIVE_ACCESS_WORDS.review}
            action={action}
          />
          {body}
        </div>
      )}
    />
  );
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
