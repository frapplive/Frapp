import {
  PageSkeleton,
  SectionSkeleton,
  SkeletonRows,
} from "@/components/shared/page-skeletons";
import { stateMicrocopy } from "@/lib/state-microcopy";

/**
 * The Actives roster while it loads: the dense member rows (checkbox, 24px
 * avatar, name, the role and email caption, points). Its search, Filter and
 * Invite are in the page's header (#5577), so nothing sits over the rows.
 */
function RosterBody() {
  return (
    <div className="@container">
      <MemberRows />
    </div>
  );
}

function MemberRows() {
  return (
    <SkeletonRows
      rows={10}
      lines={1}
      lead={["checkbox", "avatar"]}
      trailing={["hidden w-56 @2xl:block", "w-10"]}
      trailingHeight="h-[11px]"
      rowClassName="min-h-control-list-row py-1.5 pointer-coarse:min-h-11"
    />
  );
}

/** The member rows alone, for a search in flight under the live toolbar. */
export function MemberRowsSkeleton() {
  return (
    <SectionSkeleton label={stateMicrocopy.members.loading} className="">
      <MemberRows />
    </SectionSkeleton>
  );
}

/** The roster on its own, for the Actives tab's first load. */
export function MembersRosterSkeleton() {
  return (
    <SectionSkeleton label={stateMicrocopy.members.loading}>
      <RosterBody />
    </SectionSkeleton>
  );
}

/** The Alumni view's rows, right under the header (its filters are the header's menu). */
export function AlumniRowsSkeleton() {
  return (
    <SectionSkeleton label="Loading alumni directory">
      <SkeletonRows rows={8} lead="avatar" />
    </SectionSkeleton>
  );
}

/** Everything under the live title, while the tabs' search params resolve. */
export function DirectoryBodySkeleton() {
  return (
    <SectionSkeleton label="Loading directory">
      <RosterBody />
    </SectionSkeleton>
  );
}

/** `/members` while it loads: the title, then the roster. */
export function DirectoryPageSkeleton() {
  return (
    <PageSkeleton label="Loading directory">
      <RosterBody />
    </PageSkeleton>
  );
}
