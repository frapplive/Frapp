import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  SEMESTER_PAGE_WORDS,
  usePermissionList,
  useSemesterArchives,
  useSemesterDraft,
  type SettingsPageView,
  useChatOnly,
} from "@repo/hooks";
import { semesterRowValues, useNewSemester } from "@repo/hooks/new-semester";
import {
  CONTROL_WORDS,
  SEMESTER_ROLLOVER_PERMISSIONS,
  SEMESTER_SETTINGS_COPY as COPY,
  can,
  canAll,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { UNCOLORED } from "@repo/theme/paper";
import { color, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { DateField } from "@repo/ui/phone/date-field";
import { Dialog } from "@repo/ui/phone/dialog";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { PaperField } from "@repo/ui/phone/paper-field";
import { Plate, PlateRow } from "@repo/ui/phone/plate";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Semester on the phone: since when this one runs, and the ones
 * archived, in the same order and words as web's page
 * (`apps/web/frapp/settings/semester-page.tsx`). New semester, in the bar,
 * opens the form.
 *
 * What is typed there is kept when the officer goes back (`useSemesterDraft`
 * in `@repo/hooks`, which says what keeps it and what clears it), and the
 * bar then says Open draft. Who sees what follows the API, as web's page says.
 */
export function SemesterPageScreen({
  view,
  straight = false,
}: {
  view?: SettingsPageView;
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const permissions = usePermissionList();
  const chatOnly = useChatOnly();
  const canStart =
    !chatOnly && canAll(SEMESTER_ROLLOVER_PERMISSIONS, permissions);
  // A viewer who can't start one, arriving by a link, gets the page.
  return view === "new-semester" && canStart ? (
    <NewSemesterScreen canPromote={can("roles:manage", permissions)} />
  ) : (
    <SemesterScreen canStart={canStart} straight={straight} />
  );
}

function SemesterScreen({
  canStart,
  straight,
}: {
  canStart: boolean;
  straight: boolean;
}) {
  const open = useShellNav();
  const archives = useSemesterArchives();
  const { started } = useSemesterDraft();
  const { status, archives: list } = archives;
  const { since, opensOn } = semesterRowValues(status, list);
  return (
    <Screen
      bar={{
        backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter,
        main: canStart
          ? {
              label: started ? COPY.openDraft : COPY.newShort,
              track: "New semester",
              // A draft opens whenever: only a new one waits for the month.
              unmet: started ? null : opensOn,
              onPress: () =>
                open(
                  settingsPageRoute(
                    { id: "semester" },
                    { view: "new-semester" },
                  ),
                ),
            }
          : undefined,
      }}
      header={<Header title={COPY.title} picture="bunting" />}
    >
      <View style={styles.groups}>
        <Group>
          <Row
            size="large"
            // A search for a new semester lands here: what starts one is the bar's.
            setting="new-semester"
            lead={<Symbol name="calendar" tint={color.textMuted} />}
            title={COPY.currentRow}
            meta={since ?? undefined}
            metaComing={status === "loading"}
          />
        </Group>
        <View>
          <SectionHeader title={COPY.archived} />
          {status === "loading" ? (
            <Skeleton label={COPY.loadingArchives}>
              <Group>
                <SkeletonRow lead="none" size="compact" />
                <SkeletonRow lead="none" size="compact" />
              </Group>
            </Skeleton>
          ) : status === "error" ? (
            <ErrorCard
              title={COPY.loadFailed}
              onRetry={archives.retry}
              retrying={archives.retrying}
            />
          ) : list.length === 0 ? (
            <Group>
              <EmptyPlace place="records" />
            </Group>
          ) : (
            <Group>
              {list.map((archive) => (
                <Row
                  key={archive.id}
                  size="compact"
                  title={archive.label}
                  meta={SEMESTER_PAGE_WORDS.range(
                    archive.start_date,
                    archive.end_date,
                  )}
                />
              ))}
            </Group>
          )}
        </View>
      </View>
    </Screen>
  );
}

/**
 * Start a new semester, as its own screen: the one ending, on a card to be
 * filled in. Back keeps the draft; Discard draft asks first.
 */
function NewSemesterScreen({ canPromote }: { canPromote: boolean }) {
  const router = useRouter();
  const archives = useSemesterArchives();
  // Gone back while the start was out: going back again would leave Semester too.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const semester = useNewSemester({
    archives,
    canPromote,
    tell: tellAs("semester-screen: line"),
    onStarted: () => {
      if (!mounted.current) return;
      if (router.canGoBack()) router.back();
      else router.replace(settingsPageRoute({ id: "semester" }));
    },
  });
  const { hold } = usePaidWriteHold();

  return (
    <Screen
      bar={{
        backTo: COPY.title,
        main: {
          label: COPY.submit,
          track: "Start new semester",
          unmet: hold ?? semester.form.unmet,
          pending: semester.pending,
          onPress: () => semester.setConfirming(true),
        },
      }}
      header={<Header title={COPY.newTitle} picture="bunting" />}
    >
      <AtInset style={styles.form}>
        <Plate
          color={UNCOLORED}
          over={COPY.ending}
          writing
          name={(at) => (
            <PaperField
              at={at}
              role="displaySmall"
              label={COPY.nameLabel}
              placeholder={COPY.namePlaceholder}
              value={semester.draft.label}
              onChange={(label) => semester.update({ label })}
            />
          )}
        >
          <PlateRow label={COPY.firstDay}>
            <DateField
              size="small"
              label={COPY.firstDay}
              placeholder={COPY.pickDay}
              value={semester.form.start || null}
              max={semester.form.end || undefined}
              onChange={(day) => semester.update({ start: day })}
            />
          </PlateRow>
          <PlateRow label={COPY.lastDay}>
            <DateField
              size="small"
              label={COPY.lastDay}
              placeholder={COPY.pickDay}
              value={semester.form.end || null}
              min={semester.form.start || undefined}
              onChange={(day) => semester.update({ end: day })}
            />
          </PlateRow>
          {canPromote ? (
            <PlateRow label={COPY.promoteLabel(semester.pledgeTerm)}>
              <Switch
                track="semester-screen: promote label"
                label={COPY.promoteLabel(semester.pledgeTerm)}
                checked={semester.draft.promoteNewMembers}
                disabled={hold !== null || semester.pending}
                onCheckedChange={(on) =>
                  semester.update({ promoteNewMembers: on })
                }
              />
            </PlateRow>
          ) : null}
        </Plate>
        {semester.started ? (
          <View style={styles.discard}>
            <LinkButton
              label={SEMESTER_PAGE_WORDS.discardDraft}
              onPress={() => semester.setDiscarding(true)}
            />
          </View>
        ) : null}
      </AtInset>
      <Dialog
        track="semester-screen: confirm title"
        open={semester.confirming}
        onClose={() => semester.setConfirming(false)}
        title={COPY.confirmTitle(semester.form.name)}
        line={semester.confirmLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onPress={() => semester.setConfirming(false)}
            />
            <Button
              variant="main"
              label={COPY.confirm}
              onPress={semester.start}
            />
          </>
        }
      />
      <Dialog
        open={semester.discarding}
        onClose={() => semester.setDiscarding(false)}
        title={SEMESTER_PAGE_WORDS.discardTitle}
        line={SEMESTER_PAGE_WORDS.discardLine}
        actions={
          <>
            <Button
              label={SEMESTER_PAGE_WORDS.keep}
              onPress={() => semester.setDiscarding(false)}
            />
            <Button
              variant="quietDanger"
              label={SEMESTER_PAGE_WORDS.discard}
              onPress={semester.discard}
            />
          </>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  form: { gap: space[4] },
  discard: { alignItems: "center" },
});
