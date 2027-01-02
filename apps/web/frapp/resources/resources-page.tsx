"use client";

import { useSearchParams } from "next/navigation";
import { backworkViewer, resourcesViews } from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { useShellLook } from "@repo/hooks/shell-look";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { FrappLoading } from "../shell/system-pages";
import { useLinkSignInReturn } from "../settings/use-link-sign-in";
import { useShellAccess } from "../shell/use-shell-access";
import { BackworkCleanupPane } from "./backwork/backwork-cleanup";
import { BackworkPage } from "./backwork/backwork-page";
import {
  BACKWORK_CLEANUP_PANEL,
  BACKWORK_VIEW,
  BACKWORK_VIEW_PATH,
} from "./backwork/backwork-paths";
import { LibraryPage } from "./library-page";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * Resources (`/documents`), the phone's `resources/resources-screen.tsx`:
 * one page of the last meeting, the classes and the files
 * (`library-page.tsx`), with a page of its own for a folder, the meetings,
 * Backwork (`?view=backwork`) and one class in it (`&class=`), each an
 * address Back steps out of. An admin's clean-up list opens over Backwork
 * (`&panel=cleanup`, #7713).
 *
 * A member with Backwork and no documents opens on Backwork.
 */
export function ResourcesPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { access } = useShellAccess();
  const { hold, chatOnly } = usePaidWriteHold();
  // Which parts the page has, from the kept copy until the live answers are
  // in, so none lands over the files later.
  const views = resourcesViews(useShellLook().access);
  const checked = useGateOpen();
  // Open in Google Drive can send a member to link Google first.
  useLinkSignInReturn();
  const inResources = views.includes("documents");
  const viewer = views.includes("backwork")
    ? backworkViewer(access.permissions)
    : null;
  // Its own page draws from the kept names while the access check is out
  // (`drawsBeforeCheck`); Backwork, and anything an address opens, waits.
  if (!checked && (params.size > 0 || !inResources)) return <FrappLoading />;
  const at = WEB_ADDRESS_PARAMS.documents;
  if (viewer && (!inResources || params.get(at.view) === BACKWORK_VIEW)) {
    return params.get(at.panel) === BACKWORK_CLEANUP_PANEL && viewer.admin ? (
      <BackworkCleanupPane
        hold={hold}
        onBack={() => router.push(BACKWORK_VIEW_PATH)}
      />
    ) : (
      <BackworkPage
        viewer={viewer}
        hold={hold}
        chatOnly={chatOnly}
        classKey={params.get(at.class)}
        inResources={inResources}
      />
    );
  }
  return (
    <LibraryPage hold={hold} chatOnly={chatOnly} backworkViewer={viewer} />
  );
}
