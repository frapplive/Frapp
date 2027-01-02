import { useDeferredValue } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import {
  BACKWORK_SHOWN,
  BACKWORK_WORDS as WORDS,
  CLASSES_SHOWN,
  RESOURCES_WORDS,
  backworkAddedLately,
  backworkClassKinds,
  backworkClassLabel,
  backworkClassLine,
  backworkFound,
  backworkViewer,
  useBackworkClasses,
  useBackworkDraftCount,
  useBackworkLibrary,
  useBackworkSearch,
  useClassFound,
  type BackworkClass,
  type BackworkLibrary,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { color, space, text } from "@repo/theme/phone";
import {
  ClassCard,
  ClassGrid,
  PressedClassCard,
} from "@repo/ui/phone/class-card";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { backworkPath, backworkUploadPath } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { ActiveFilterChips } from "@repo/ui/phone/active-filter-chips";
import type { BarMain } from "@repo/ui/phone/bar-main";
import type { BarSearch } from "@repo/ui/phone/bar-middle";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import {
  Skeleton,
  SkeletonClassCards,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { ViewWord } from "@repo/ui/phone/view-word";
import { TICKET_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { BackworkFailed } from "./backwork-failed";
import { BackworkRows, useBackworkMenu } from "./backwork-rows";
import { Section } from "./section";

/**
 * Backwork on the phone (`/resources?view=backwork`): its classes as cards,
 * then the files added last. A search or a filter lists the files it finds
 * instead. Upload, here and in a class, adds files; the officer's tidying is on
 * the web alone.
 */
export function BackworkScreen({
  title,
  classKey,
}: {
  title: string;
  /** One class's own page. */
  classKey: string | null;
}) {
  const { access } = useShellAccess();
  const { hold, chatOnly } = usePaidWriteHold();
  const viewer = backworkViewer(access.permissions);
  const library = useBackworkLibrary(true);
  const classes = useBackworkClasses(library.rows);
  const menu = useBackworkMenu(viewer, library.coursesReady, hold);
  const upload = (course: BackworkClass["course"]) =>
    viewer.uploads && !chatOnly
      ? {
          label: WORDS.upload,
          symbol: "upload" as const,
          unmet: hold,
          onPress: () => router.push(asRoute(backworkUploadPath(course))),
        }
      : null;
  if (classKey !== null) {
    return (
      <ClassScreen
        classKey={classKey}
        library={library}
        classes={classes}
        menu={menu}
        upload={upload}
      />
    );
  }
  return (
    <ClassesScreen
      title={title}
      library={library}
      classes={classes}
      menu={menu}
      upload={upload}
      uploads={viewer.uploads}
    />
  );
}

type Backwork = {
  library: BackworkLibrary;
  classes: readonly BackworkClass[];
  menu: ReturnType<typeof useBackworkMenu>;
  /** The bar's Upload, into a class or to none, for whoever may. */
  upload: (
    course: BackworkClass["course"],
  ) => (BarMain & { onPress: () => void }) | null;
};

const openClass = (key: string) => router.push(asRoute(backworkPath(key)));

function ClassesScreen({
  title,
  library,
  classes,
  menu,
  upload,
  uploads,
}: Backwork & { title: string; uploads: boolean }) {
  const add = upload(null);
  const drafts = useBackworkDraftCount(uploads);
  const [typed, setTyped] = useKeptView("backwork:search", "");
  const query = useDeferredValue(typed);
  const search = useBackworkSearch(library.rows, query);
  const [allClasses, setAllClasses] = useKeptView("backwork:classes", false);
  const has = !!library.rows?.length;

  let body;
  if (!library.rows) {
    body = <NotRead library={library} />;
  } else if (!has) {
    body = (
      <EmptyPlace place="backwork" onAdd={add?.onPress} unmet={add?.unmet} />
    );
  } else if (search.narrowed) {
    const { results } = search;
    const shown = search.all ? results : results.slice(0, BACKWORK_SHOWN);
    body =
      results.length === 0 ? (
        <NothingFound
          query={query}
          line={WORDS.noMatch}
          label={WORDS.clearAll}
          onClear={() => {
            setTyped("");
            search.clearFilters();
          }}
        />
      ) : (
        <Section
          title={WORDS.files}
          count={results.length}
          action={
            results.length > shown.length ? (
              <LinkButton
                track="Show all backwork"
                label={WORDS.showMore(results.length)}
                onPress={search.showAll}
              />
            ) : undefined
          }
        >
          <BackworkRows rows={backworkFound(shown, classes)} menu={menu} />
        </Section>
      );
  } else {
    const shown = allClasses ? classes : classes.slice(0, CLASSES_SHOWN);
    body = (
      <>
        <ClassGrid>
          {shown.map((entry) => (
            <PressedClassCard
              key={entry.key}
              track="Class in Backwork"
              label={backworkClassLabel(entry)}
              code={entry.code}
              name={entry.about ?? undefined}
              line={backworkClassLine(entry)}
              color={entry.color}
              onOpen={() => openClass(entry.key)}
            />
          ))}
        </ClassGrid>
        {shown.length < classes.length ? (
          <View style={styles.all}>
            <LinkButton
              track="Show all classes"
              label={WORDS.showMore(classes.length)}
              onPress={() => setAllClasses(true)}
            />
          </View>
        ) : null}
        <Section title={WORDS.addedLately}>
          <BackworkRows rows={backworkAddedLately(classes)} menu={menu} />
        </Section>
      </>
    );
  }
  const field: BarSearch | null = has
    ? { value: typed, onChange: setTyped, placeholder: WORDS.search }
    : null;
  return (
    <Screen
      refreshable
      keep="backwork"
      bar={{ search: field, main: add }}
      header={
        <Header
          title={title}
          picture="library"
          view={
            has && search.filterRows.length > 0 ? (
              <ViewWord
                label={RESOURCES_WORDS.backwork}
                filter={{ rows: search.filterRows }}
              />
            ) : undefined
          }
        />
      }
    >
      <View style={styles.page}>
        <ReadOnlyRow />
        {drafts > 0 ? (
          <AtInset>
            <View style={styles.drafts}>
              <Text style={styles.line}>{WORDS.drafts(drafts)}</Text>
              <LinkButton
                label={WORDS.reviewDrafts}
                onPress={() => router.push(asRoute(backworkUploadPath()))}
              />
            </View>
          </AtInset>
        ) : null}
        {has ? <ActiveFilterChips filters={search.filterRows} /> : null}
        {body}
      </View>
      {menu.dialogs}
    </Screen>
  );
}

/** One class: its card, then its files by what kind they are. */
function ClassScreen({
  classKey,
  library,
  classes,
  menu,
  upload,
}: Backwork & { classKey: string }) {
  const [typed, setTyped] = useKeptView(`backwork:${classKey}:search`, "");
  const query = useDeferredValue(typed);
  const entry = classes.find(({ key }) => key === classKey) ?? null;
  const found = useClassFound(entry, query);
  return (
    <Screen
      refreshable
      keep={`backwork:${classKey}`}
      bar={{
        search: entry
          ? {
              value: typed,
              onChange: setTyped,
              placeholder: RESOURCES_WORDS.searchClass(entry.code),
            }
          : null,
        main: entry ? upload(entry.course) : null,
      }}
    >
      <View style={styles.page}>
        <ReadOnlyRow />
        {!library.rows ? (
          <NotRead library={library} />
        ) : !entry || !found ? (
          <EmptyLine
            line={WORDS.noSuchClass}
            action={
              <LinkButton
                label={RESOURCES_WORDS.allClasses}
                onPress={() => router.dismissTo(asRoute(backworkPath()))}
              />
            }
          />
        ) : (
          <>
            <ClassHead entry={entry} />
            {found.rows.length === 0 ? (
              <NothingFound query={query} onClear={() => setTyped("")} />
            ) : (
              backworkClassKinds(found).map(({ heading, rows }) => (
                <Section key={heading} title={heading} count={rows.length}>
                  <BackworkRows rows={rows} menu={menu} />
                </Section>
              ))
            )}
          </>
        )}
      </View>
      {menu.dialogs}
    </Screen>
  );
}

function ClassHead({ entry }: { entry: BackworkClass }) {
  const name = entry.name ?? entry.code;
  useTopName(name, TICKET_NAME_AWAY);
  const line = backworkClassLine(entry, { teachers: true });
  return (
    <AtInset>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={backworkClassLabel(entry, { teachers: true })}
      >
        <ClassCard
          open
          code={entry.code}
          name={entry.about ?? undefined}
          line={line}
          color={entry.color}
        />
      </View>
    </AtInset>
  );
}

/** Before the library is in: its shape, or that it didn't load. */
function NotRead({ library }: { library: BackworkLibrary }) {
  return library.failed ? (
    <BackworkFailed library={library} />
  ) : (
    <Skeleton label={WORDS.loading}>
      <View style={styles.page}>
        <SkeletonClassCards over="page" />
        <View>
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
  all: { alignItems: "center" },
  drafts: { alignItems: "flex-start", gap: space[1] },
  line: { ...text("label"), color: color.textMuted },
});
