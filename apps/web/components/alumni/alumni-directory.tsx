"use client";

import {
  useAddressParams,
  useDeadAddressParam,
} from "@/lib/address/use-address-params";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";

import { DIRECTORY_COPY, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { describeLoadFailure } from "@repo/hooks/error-copy";
import { useMemo, useState } from "react";
import { useAlumni, useMemberDisplayNames } from "@repo/hooks";
import {
  alumniFilterOptions,
  alumniFilterRows,
  alumniFiltersOn,
  effectiveAlumniFilter,
  filterAlumni,
  NO_ALUMNI_FILTER,
  type AlumniFilter,
} from "@repo/hooks/alumni-filter-rows";
import { memberLabel } from "@repo/hooks/display-names";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { PageActions } from "@/components/layout/page-actions";
import { ActiveFilterChips, FilterMenu } from "@/components/shared/filter-menu";
import { HEADER_SEARCH_FOLD_BELOW } from "@/components/shared/header-search";
import { useIsNarrow } from "@/lib/use-is-narrow";
import { anyReadUncached } from "@/components/shared/async-states";
// The nested family for everything that replaces the *list*, on the reasoning
// `members-directory.tsx` spells out: the whole-screen variants paint `--card`,
// and this lane just deleted every card on the route. The no-chapter branch
// below is the one exception and says why in place.
import { NestedError, NestedOffline } from "@/components/shared/nested-states";
import { InlineNote, InlineNoteAction } from "@/components/shared/inline-note";
import { denseListClassName } from "@/components/shared/table-controls";
import { MemberDetailSheet } from "@/components/members/member-detail-sheet";
import { useNetwork } from "@/lib/providers/network-provider";
import { asArray, cn, initials } from "@/lib/utils";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { AlumniRowsSkeleton } from "@/components/members/directory-skeleton";

type AlumniRow = {
  id: string;
  user_id: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  graduation_year: number | null;
  major?: string | null;
  current_city: string | null;
  current_company: string | null;
  email: string | null;
};

const MEMBER_PARAM = WEB_ADDRESS_PARAMS.members.member;

/**
 * The alumni half of the Directory.
 *
 * **Flat, not carded, and the card count is the point.** This screen used to
 * render N + 2 `<Card>`s: a no-chapter guard card, a filter card, and one card
 * per alumnus in a three-column grid. Board `1t` deletes the filter card and
 * the table card one route over, and the per-alumnus cards became rows in
 * the same flush list the actives half renders. The filters are the header's
 * one Filter menu since #6265, so nothing sits over the rows at rest.
 *
 * **Rows open the actives' `MemberDetailSheet` (#2484).** They used to be
 * rows of facts with no detail surface, which was harmless while the Actives
 * tab also listed every alumnus. It no longer does, and that sheet is where
 * roles are assigned, so a non-interactive row here would leave an officer no
 * way on web to correct a mistaken Alumni role or remove an alumnus. Mobile's
 * s13 already opens its sheet from both tabs.
 */

export function AlumniDirectory() {
  const { isOffline } = useNetwork();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  // An alum's initials wear the color they wear everywhere else (#3860).
  const { avatarTintFor } = useMemberDisplayNames();

  // The row as it was when opened, not an id looked up in `alumni`: the sheet
  // stays open after a role save, and revoking the Alumni role refetches this
  // list without the member in it — a lookup would empty the sheet mid-edit.
  // The sheet re-reads the member by id itself, so the snapshot only seeds it.
  const [openAlumnus, setOpenAlumnus] = useState<AlumniRow | null>(null);
  // Open is the address's `member=` (#6046, spec § Addresses), pushed, so
  // Back returns to the list; the snapshot above only seeds the sheet.
  const memberParam = useAddressParams([MEMBER_PARAM]).values[MEMBER_PARAM];
  const sheetOpen = memberParam !== null;
  const setSheetOpen = (open: boolean) => {
    if (!open) closeAddress([MEMBER_PARAM]);
  };
  // Graduation year, city and company, picked from what the alumni have
  // (#6265), through the header's one Filter menu as the Actives view's
  // filters are. The whole list is read once and narrowed here, so a pick
  // lands at once and the options are every value on the list.
  const [picks, setPicks] = useState<AlumniFilter>(NO_ALUMNI_FILTER);
  const query = useAlumni();

  const everyAlumnus = useMemo(
    () => asArray<AlumniRow>(query.data),
    [query.data],
  );
  const filterOptions = useMemo(
    () => alumniFilterOptions(everyAlumnus),
    [everyAlumnus],
  );
  // A pick whose option is gone (the last alumnus in that city moved)
  // reads as unpicked rather than emptying the list.
  const filter = useMemo(
    () => effectiveAlumniFilter(picks, filterOptions),
    [picks, filterOptions],
  );
  const alumni = useMemo(
    () => filterAlumni(everyAlumnus, filter),
    [everyAlumnus, filter],
  );
  const filters = alumniFilterRows({
    options: filterOptions,
    filter,
    // Functional, so Clear all's one write per row each land on the last.
    onChange: (patch) =>
      setPicks((current) => ({
        ...effectiveAlumniFilter(current, filterOptions),
        ...patch,
      })),
  });
  // An alumnus the address names who isn't on the unfiltered list (left, or
  // hidden from this viewer): said, and taken out of the address.
  const deadAlumnus = useDeadAddressParam(
    MEMBER_PARAM,
    memberParam,
    query.data !== undefined &&
      !query.isFetching &&
      memberParam !== null &&
      openAlumnus?.user_id !== memberParam &&
      !everyAlumnus.some((alum) => alum.user_id === memberParam),
  );
  // A filter that is on is the difference between "this chapter has no
  // alumni" and "nothing matched what you asked for" — the two states the
  // board draws separately (`3b`).
  const filtered = alumniFiltersOn(filter) > 0;
  // Below a 52rem page the header's count goes, as on the Actives view.
  const [pageRef, narrowMeasured] = useIsNarrow<HTMLElement>(
    HEADER_SEARCH_FOLD_BELOW,
  );
  const narrow = narrowMeasured === true;

  function clearFilters() {
    setPicks(NO_ALUMNI_FILTER);
  }

  if (!activeChapterId) {
    // With no chapter there is nothing to list, and not an error: one line
    // (empty-states plan, 2026-11-07), like every other zero on the page.
    return <InlineNote>Pick a chapter to browse alumni.</InlineNote>;
  }

  // One read, keyed by the chapter alone, so offline the cached list stays
  // and the filters keep narrowing it; this replaces the list only when
  // nothing was ever read.
  if (isOffline && anyReadUncached(query)) {
    return (
      <NestedOffline
        sole
        title="Alumni unavailable offline"
        description="Reconnect to load alumni records."
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <section ref={pageRef} aria-label="Alumni" className="space-y-3">
      {deadAlumnus !== null ? (
        // An alumnus from the address who isn't here (§ Addresses).
        <p role="status" className="text-sm text-muted-foreground">
          That member isn&apos;t in the directory. They may have left the
          chapter, or you may not have access.
        </p>
      ) : null}
      {/*
        The count, then the one Filter menu, in the page's header beside the
        Actives / Alumni views, as the Actives list's are (#5577, #6265).
        Its rows are Graduation year, City and Company, each picked from what
        the alumni have (`@repo/hooks/alumni-filter-rows`, the phone's rows
        too); the filters that are on show as chips under the header.
      */}
      <PageActions>
        {query.isSuccess && !narrow ? (
          <span className="min-w-0 truncate text-sm text-muted-foreground tabular-nums">
            {`${alumni.length} alum${alumni.length === 1 ? "" : "ni"}`}
          </span>
        ) : null}
        {filters.length > 0 ? (
          <FilterMenu filters={filters} thing="alumni" />
        ) : null}
      </PageActions>
      <ActiveFilterChips filters={filters} />

      {query.isPending ? (
        <AlumniRowsSkeleton />
      ) : query.isError ? (
        <NestedError
          sole
          title="Couldn't load alumni"
          description={describeLoadFailure(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : alumni.length === 0 ? (
        // One line where the rows go (empty-states plan rule 7).
        filtered ? (
          <InlineNote>
            {DIRECTORY_COPY.alumniNoFilterMatches}{" "}
            <InlineNoteAction onClick={clearFilters}>
              Clear filters
            </InlineNoteAction>
          </InlineNote>
        ) : (
          <InlineNote>{DIRECTORY_COPY.alumniEmpty}</InlineNote>
        )
      ) : (
        /*
          The actives list's row grammar, minus the two things an alumnus does
          not have: a checkbox (there is no bulk action here) and a presence dot
          (alumni are not on the chapter socket). Same `divide-y` + `border-t`
          rule, same 36/44 row, same `·`-joined meta line with the free-text
          field last so a long bio is what an ellipsis takes.

          `role="list"` for the reason `members-directory.tsx` spells out:
          flexing the `<li>` drops the semantics WebKit reads off it.
        */
        <ul role="list" className={denseListClassName}>
          {alumni.map((alum) => {
            const id = alum.id ?? alum.user_id;
            const name = memberLabel(alum.display_name, alum.user_id);
            /*
              The bounded fields only. The bio used to ride at the end of this
              join on lane 4's "free text last" rule, and that rule does not
              transfer: on `/documents` the description trails one short date
              and a folder name, where here three fields precede it in half a
              row, so an ellipsis took the bio in full at every width — and
              the row is no place to read a bio in full. It gets its own line
              below, and the whole of it is in the detail sheet.
            */
            const meta = [
              alum.graduation_year ? `Class of ${alum.graduation_year}` : null,
              alum.major,
              alum.current_company,
              alum.current_city,
            ]
              .filter(Boolean)
              .join(" · ");
            const open = () => {
              setOpenAlumnus(alum);
              pushAddress({ [MEMBER_PARAM]: alum.user_id });
            };
            const label = [name, meta || null, alum.bio || null]
              .filter(Boolean)
              .join(", ");
            return (
              <li key={id} className="flex">
                {/*
                  The row is the control, as on the actives list, and for the
                  same reason it carries an `aria-label` restating every fact
                  shown: the label replaces the subtree's text as the name.
                */}
                <button
                  type="button"
                  onClick={open}
                  aria-label={label}
                  className={cn(
                    "flex min-h-control-list-row min-w-0 flex-1 items-start gap-2.5 rounded-md px-2 py-1 text-left transition-colors",
                    "pointer-coarse:min-h-11 hover:bg-card-hover hover:text-foreground",
                    FOCUS_RING_OFFSET,
                  )}
                >
                  <Avatar className="mt-0.5 h-6 w-6 shrink-0">
                    {alum.avatar_url ? (
                      <AvatarImage src={alum.avatar_url} alt="" />
                    ) : null}
                    <AvatarFallback
                      className="text-[9px]"
                      tint={alum.user_id ? avatarTintFor(alum.user_id) : null}
                    >
                      {initials(alum.display_name)}
                    </AvatarFallback>
                  </Avatar>
                  {/*
                    Name over meta below the page's `@xl` (576px), side by side above it. Never
                    `hidden sm:block` on the meta line, which an earlier draft
                    did: on the screen whose entire purpose is class year,
                    company and city, that put all three in no visible form
                    below 640px. The row's `aria-label` would still carry them
                    now, but a sighted phone user reads the row, not the label.

                    Spans, not divs: a `<button>` may only hold phrasing
                    content, the same reason the actives row is built of spans.
                  */}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 flex-col @xl:flex-row @xl:items-center @xl:gap-3">
                      <span className="min-w-0 truncate text-sm font-semibold @xl:flex-1">
                        {name}
                      </span>
                      <span className="min-w-0 truncate text-caption text-muted @xl:flex-1">
                        {meta}
                      </span>
                    </span>
                    {alum.bio ? (
                      <span className="line-clamp-1 text-caption text-muted">
                        {alum.bio}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <MemberDetailSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        userId={memberParam}
        onLeaveForMessage={() => replaceAddress({ [MEMBER_PARAM]: null })}
        initialMember={
          openAlumnus?.user_id === memberParam
            ? openAlumnus
            : (alumni.find((alum) => alum.user_id === memberParam) ?? null)
        }
        // Alumni accrue no points (`spec/behavior/alumni.md`), and the
        // leaderboard this would come from ranks actives, so the sheet draws
        // no Points row.
        docked
        backLabel="Back to directory"
      />
    </section>
  );
}
