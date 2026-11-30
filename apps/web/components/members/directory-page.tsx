"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { pushAddress } from "@/lib/address/address";
import { PageViews } from "@/components/layout/page-actions";
import { ViewLabels } from "@/components/shared/view-labels";
import { MembersDirectory } from "@/components/members/members-directory";
import { AlumniDirectory } from "@/components/alumni/alumni-directory";
import { useIsCouncil } from "@/lib/hooks/use-tenant-kind";
import { DirectoryBodySkeleton } from "@/components/members/directory-skeleton";
import { Can } from "@/components/shared/can";
import { PermissionsOfflineSurface } from "@/components/shared/async-states";
import { NestedError } from "@/components/shared/nested-states";
import { describeLoadFailure } from "@repo/hooks/error-copy";

/**
 * Actives and alumni, one surface, two views.
 *
 * These shipped as two sidebar rows pointing at two routes, which asked every
 * member to know in advance which list a person was on before they could look
 * them up. They are one directory, so they are one screen; the nav collapses to
 * a single Directory row.
 *
 * `/alumni` still resolves — it redirects here with `?tab=alumni`, the same
 * shape `/roles` uses to reach Settings → Roles — so existing links and
 * bookmarks keep working.
 *
 * **Actives and Alumni are plain words beside the title** (`ViewLabels` in
 * `PageViews`), not an underlined tab row in the body: two named sets people
 * switch between all day are a page's views (rulebook § 9, Filtering a list;
 * `components.md` § View labels, Paul 2026-11-24). The body then opens on
 * the first member, with search, the one Filter menu and Invite in the
 * header (#5577), as Slack's member directory and Linear's members page do.
 * There is no List | Grid: view switchers are out (#5577, after #5576).
 */
type DirectoryView = "members" | "alumni";

const DIRECTORY_VIEWS = [
  { value: "members", label: "Actives" },
  { value: "alumni", label: "Alumni" },
] as const satisfies readonly { value: DirectoryView; label: string }[];

const DEFAULT_VIEW: DirectoryView = "members";

function DirectoryPageContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get(WEB_ADDRESS_PARAMS.members.tab);

  // The URL is the view, rather than a seed for local state that then drifts
  // from it. `/alumni` is now the only legacy entry point into the alumni list
  // and it arrives as a redirect to `?tab=alumni`; with the view held in state
  // and synced by an effect keyed on the param, a member who had since clicked
  // "Actives" would land on Actives every subsequent time they followed an
  // `/alumni` link — the param never changed value, so the effect never ran.
  const activeView: DirectoryView =
    tabParam === "alumni" ? "alumni" : DEFAULT_VIEW;

  // A council has no alumni (no Alumni role, and its routes refuse the
  // alumni read), so its Directory is the one list, with no views (#5933).
  const isCouncil = useIsCouncil();

  function selectView(next: DirectoryView) {
    // Pushed (#6046, spec § Addresses): Alumni is a step Back returns from.
    // Members is the bare address; a member open on one view closes with it.
    pushAddress({
      [WEB_ADDRESS_PARAMS.members.tab]: next === DEFAULT_VIEW ? null : next,
      [WEB_ADDRESS_PARAMS.members.member]: null,
    });
  }

  if (isCouncil) return <MembersDirectory />;

  return (
    <>
      <PageViews>
        <ViewLabels
          label="Which members"
          options={DIRECTORY_VIEWS}
          value={activeView}
          onChange={selectView}
        />
      </PageViews>
      {/*
        One list mounted at a time, so each list's own header actions
        (`PageActions`) are the only ones in the header: Invite, and the
        invites read behind it, never reach the Alumni view.
      */}
      {activeView === "alumni" ? <AlumniDirectory /> : <MembersDirectory />}
    </>
  );
}

// `DirectoryPageContent` reads `?tab=` via `useSearchParams`, which Next
// requires to sit under a Suspense boundary (matches the settings page).
export function DirectoryPage() {
  // Also drawn before a chapter is known, when it shows its own skeleton or
  // "Pick a chapter" state with its reads disabled: no permission has been
  // read yet, so the denied line would be untrue (`Can` `noChapterFallback`).
  const body = <DirectoryPageContent />;
  return (
    // A container (#4033): beside chat (#3779) the page is narrow while the
    // window is wide, so both lists' rows count the page's width.
    <div className="@container space-y-6">
      {/*
        The roster rows, drawn as they will load, so reading `?tab=` does not
        swap a placeholder for the page.
      */}
      <Suspense fallback={<DirectoryBodySkeleton />}>
        {/*
          Both lists read behind `members:view` (the members and alumni
          controllers are class-level gated), so a role without it gets the
          screen-level denied line, not a load error whose Retry can never
          succeed (#4225). The gate also keeps the lists unmounted, so their
          reads never fire for that viewer.
        */}
        <Can
          permission="members:view"
          noChapterFallback={body}
          fallback={<DirectoryBodySkeleton />}
          deniedFallback={
            <p className="text-sm text-muted-foreground">
              Your role can&apos;t see the directory. Ask your chapter president
              for access.
            </p>
          }
          offlineFallback={(retry) => (
            <PermissionsOfflineSurface
              description="Reconnect to check whether you can see the directory."
              onRetry={retry}
            />
          )}
          errorFallback={(retry, error) => (
            <NestedError
              sole
              title="Couldn't check your access"
              description={describeLoadFailure(error)}
              onRetry={retry}
            />
          )}
        >
          {body}
        </Can>
      </Suspense>
    </div>
  );
}
