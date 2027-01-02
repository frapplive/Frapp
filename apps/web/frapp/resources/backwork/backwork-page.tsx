"use client";

import { useDeferredValue, type ReactNode } from "react";
import {
  BACKWORK_SHOWN,
  BACKWORK_WORDS as WORDS,
  CLASSES_SHOWN,
  RESOURCES_WORDS,
  backworkAddedLately,
  backworkClassKinds,
  backworkClassLine,
  backworkFound,
  useBackworkClasses,
  useBackworkDraftCount,
  useBackworkLibrary,
  useBackworkSearch,
  useClassFound,
  type BackworkClass,
  type BackworkLibrary,
  type BackworkViewer,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { ClassCard, ClassGrid } from "@repo/ui/web/class-card";
import { PLACE_PATHS, shellPage } from "../../shell/pages";
import { ReadOnlyRow } from "../../shell/read-only-row";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Pane, PaneBody } from "../../ui/pane";
import { FilterButton, PaneHeader } from "../../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { LinkButton, WordLink } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import {
  Skeleton,
  SkeletonClassCards,
  SkeletonRow,
} from "@repo/ui/web/skeleton";
import { ResourcesPath } from "../resources-place";
import { Section } from "../section";
import { BackworkFailed } from "./backwork-failed";
import { BackworkRows, useBackworkMenu } from "./backwork-menu";
import {
  BACKWORK_CLEANUP_PATH,
  BACKWORK_UPLOAD_PATH,
  BACKWORK_VIEW_PATH,
  backworkUploadPath,
} from "./backwork-paths";
import {
  BackworkZip,
  useBackworkZip,
  type BackworkZipping,
} from "./backwork-zip";
import { ClassLink } from "./class-link";
import { useRouter } from "@repo/ui/web/page-move";

type Backwork = {
  library: BackworkLibrary;
  classes: readonly BackworkClass[];
  menu: ReturnType<typeof useBackworkMenu>;
  zip: BackworkZipping;
};

/**
 * Backwork on web (`/documents?view=backwork`), the phone's
 * `resources/backwork-screen.tsx`: its classes as cards, then the files
 * added last, and one class on a page of its own (`&class=`). A search or a
 * filter lists the files it finds instead. An uploader has bulk upload in
 * the header, which a class fills in as its own, and an admin the clean-up
 * list.
 */
export function BackworkPage({
  viewer,
  hold,
  chatOnly,
  classKey,
  inResources,
}: {
  viewer: BackworkViewer;
  /** Why a paid write can't be made right now, or null. */
  hold: string | null;
  chatOnly: boolean;
  /** One class's own page. */
  classKey: string | null;
  /** The member has documents too, so this is a page inside Resources. */
  inResources: boolean;
}) {
  const router = useRouter();
  const page = shellPage(PLACE_PATHS.resources);
  const library = useBackworkLibrary(true);
  const classes = useBackworkClasses(library.rows);
  const menu = useBackworkMenu(library, viewer, hold);
  const zip = useBackworkZip();
  const backwork = { library, classes, menu, zip };
  const open = classes.find(({ key }) => key === classKey);
  // A class's own Upload waits for the class, whose department and number it
  // fills in.
  const upload =
    viewer.uploads && !chatOnly && (classKey === null || open)
      ? () => router.push(backworkUploadPath(open?.course))
      : undefined;
  return (
    <Pane>
      <PaneHeader
        title={page.title}
        // A file's arrow goes back to the class it was in, by its name.
        name={open ? open.code : RESOURCES_WORDS.backwork}
        panes={
          // Opening the clean-up list is a read: its own writes wait out a
          // paid-write hold, each saying why (`backwork-cleanup.tsx`).
          viewer.admin && !chatOnly ? (
            <IconButton
              symbol="tool"
              label={WORDS.cleanUp}
              word={WORDS.cleanUpTitle}
              onClick={() => router.push(BACKWORK_CLEANUP_PATH)}
            />
          ) : undefined
        }
        action={
          upload ? (
            <Button
              label={WORDS.upload}
              variant="main"
              unmet={hold}
              onClick={upload}
            />
          ) : undefined
        }
      />
      <PaneBody keep={classKey === null ? "backwork" : `backwork:${classKey}`}>
        <ReadOnlyRow />
        {classKey === null ? (
          <BackworkTop
            {...backwork}
            inResources={inResources}
            viewer={viewer}
            hold={hold}
            onUpload={upload}
          />
        ) : (
          <ClassPage
            key={classKey}
            {...backwork}
            classKey={classKey}
            inResources={inResources}
          />
        )}
      </PaneBody>
      {menu.dialogs}
    </Pane>
  );
}

function BackworkTop({
  library,
  classes,
  menu,
  zip,
  inResources,
  viewer,
  hold,
  onUpload,
}: Backwork & {
  inResources: boolean;
  viewer: BackworkViewer;
  hold: string | null;
  onUpload?: () => void;
}) {
  const drafts = useBackworkDraftCount(viewer.uploads);
  const [typed, setTyped] = useKeptView("backwork:search", "");
  // The field keeps up with the keys; the list follows a moment behind.
  const query = useDeferredValue(typed);
  const search = useBackworkSearch(library.rows, query);

  let body: ReactNode;
  if (!library.rows) {
    body = <NotRead library={library} />;
  } else if (library.rows.length === 0) {
    body = <EmptyPlace place="backwork" onAdd={onUpload} unmet={hold} />;
  } else {
    body = (
      <>
        <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-2">
          <div className="fr:min-w-0 fr:flex-1">
            <SearchField
              size="base"
              value={typed}
              onChange={setTyped}
              placeholder={WORDS.search}
            />
          </div>
          {search.filterRows.length > 0 ? (
            <FilterButton size="base" count={search.filterCount}>
              <FilterRowsBody filters={search.filterRows} />
            </FilterButton>
          ) : null}
        </div>
        <ActiveFilterChips filters={search.filterRows} />
        {search.narrowed ? (
          <Found
            search={search}
            classes={classes}
            menu={menu}
            zip={zip}
            query={query}
            onClear={() => {
              setTyped("");
              search.clearFilters();
            }}
          />
        ) : (
          <ClassList classes={classes} menu={menu} />
        )}
      </>
    );
  }
  return (
    <>
      {inResources ? <ResourcesPath here={RESOURCES_WORDS.backwork} /> : null}
      {drafts > 0 ? <DraftsLine count={drafts} /> : null}
      {body}
    </>
  );
}

function ClassList({ classes, menu }: Pick<Backwork, "classes" | "menu">) {
  const [all, setAll] = useKeptView("backwork:classes", false);
  const shown = all ? classes : classes.slice(0, CLASSES_SHOWN);
  return (
    <div className="fr:flex fr:shrink-0 fr:flex-col fr:gap-6">
      <ClassGrid>
        {shown.map((entry) => (
          <ClassLink key={entry.key} entry={entry} />
        ))}
      </ClassGrid>
      {shown.length < classes.length ? (
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={WORDS.showMore(classes.length)}
            track="Show all classes"
            onClick={() => setAll(true)}
          />
        </div>
      ) : null}
      <Section title={WORDS.addedLately}>
        <BackworkRows rows={backworkAddedLately(classes)} menu={menu} />
      </Section>
    </div>
  );
}

/** The files a search or a filter finds, and all of them as a zip. */
function Found({
  search,
  classes,
  menu,
  zip,
  query,
  onClear,
}: Pick<Backwork, "classes" | "menu" | "zip"> & {
  search: ReturnType<typeof useBackworkSearch>;
  query: string;
  onClear: () => void;
}) {
  const { results } = search;
  if (results.length === 0) {
    return (
      <NothingFound
        query={query}
        line={WORDS.noMatch}
        label={WORDS.clearAll}
        onClear={onClear}
      />
    );
  }
  const shown = search.all ? results : results.slice(0, BACKWORK_SHOWN);
  return (
    <Section
      title={WORDS.files}
      count={results.length}
      action={<BackworkZip rows={results.map(({ item }) => item)} zip={zip} />}
    >
      <BackworkRows rows={backworkFound(shown, classes)} menu={menu} />
      {results.length > shown.length ? (
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={WORDS.showMore(results.length)}
            track="Show all backwork"
            onClick={search.showAll}
          />
        </div>
      ) : null}
    </Section>
  );
}

/** One class: its card, then its files by what kind they are. */
function ClassPage({
  library,
  classes,
  menu,
  zip,
  classKey,
  inResources,
}: Backwork & { classKey: string; inResources: boolean }) {
  const [typed, setTyped] = useKeptView(`backwork:${classKey}:search`, "");
  const query = useDeferredValue(typed);
  const entry = classes.find(({ key }) => key === classKey) ?? null;
  const found = useClassFound(entry, query);
  const steps = inResources
    ? [{ label: RESOURCES_WORDS.backwork, href: BACKWORK_VIEW_PATH }]
    : [];
  if (!library.rows) return <NotRead library={library} />;
  if (!entry || !found) {
    return (
      <EmptyLine
        line={WORDS.noSuchClass}
        action={
          <WordLink
            label={RESOURCES_WORDS.allClasses}
            opens
            href={BACKWORK_VIEW_PATH}
          />
        }
      />
    );
  }
  return (
    <>
      <ResourcesPath steps={steps} here={entry.name ?? entry.code}>
        {found.rows.length > 0 ? (
          <BackworkZip rows={found.rows} zip={zip} />
        ) : null}
      </ResourcesPath>
      <div className="fr:shrink-0">
        <SearchField
          value={typed}
          onChange={setTyped}
          placeholder={RESOURCES_WORDS.searchClass(entry.code)}
        />
      </div>
      <div className="fr:flex fr:shrink-0 fr:flex-col fr:gap-6">
        <ClassCard
          open
          code={entry.code}
          name={entry.about ?? undefined}
          line={backworkClassLine(entry, { teachers: true })}
          color={entry.color}
        />
        {found.rows.length === 0 ? (
          <NothingFound query={query} onClear={() => setTyped("")} />
        ) : (
          backworkClassKinds(found).map(({ heading, rows }) => (
            <Section key={heading} title={heading} count={rows.length}>
              <BackworkRows rows={rows} menu={menu} />
            </Section>
          ))
        )}
      </div>
    </>
  );
}

/** Before the library is in: its shape, or that it didn't load. */
function NotRead({ library }: { library: BackworkLibrary }) {
  return library.failed ? (
    <BackworkFailed library={library} />
  ) : (
    <Skeleton
      label={WORDS.loading}
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-6"
    >
      <SkeletonClassCards count={6} />
      <Group>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Group>
    </Skeleton>
  );
}

/**
 * The member's drafts, one line over the classes (§ Drafts and the Review
 * Table), so a batch started yesterday isn't forgotten.
 */
function DraftsLine({ count }: { count: number }) {
  const router = useRouter();
  return (
    <p className="fr:m-0 fr:flex fr:shrink-0 fr:flex-wrap fr:items-center fr:gap-x-2 fr:text-label fr:text-text-muted">
      {WORDS.drafts(count)}
      <LinkButton
        label={WORDS.reviewDrafts}
        onClick={() => router.push(BACKWORK_UPLOAD_PATH)}
      />
    </p>
  );
}
