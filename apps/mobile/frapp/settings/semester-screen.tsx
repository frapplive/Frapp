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
import { color, space } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { AtInset } from "../ui/edge";
import { EmptyPlace } from "../ui/empty-place";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Semester on the phone (3F4, #7446; R15Settings): the same rows
 * in the same order and words as web's page
 * (`apps/web/frapp/settings/semester-page.tsx`), with Start a new semester
 * as its own screen. Today's phone has no rollover; this is new here.
 *
 * What is typed on Start a new semester is kept when the officer goes back
 * (`useSemesterDraft` in `@repo/hooks`, which says what keeps it and what
 * clears it), and the row then says Draft. Who sees what follows the API,
 * as web's page says.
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

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

function SemesterScreen({
  canStart,
  straight,
}: {
  canStart: boolean;
  straight: boolean;
}) {
  const open = useShellNav();
  const archives = useSemesterArchives();
  const { status, archives: list } = archives;
  const { since, opensOn } = semesterRowValues(status, list);
  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      header={<Header title={COPY.title} picture="bunting" />}
    >
      <View style={styles.groups}>
        <View>
          <SectionHeader title={COPY.thisSemester} />
          <Group>
            <Row
              size="compact"
              title={COPY.currentRow}
              meta={since ?? undefined}
            />
            {canStart ? (
              <StartRow
                opensOn={opensOn}
                onOpen={() =>
                  open(
                    settingsPageRoute(
                      { id: "semester" },
                      { view: "new-semester" },
                    ),
                  )
                }
              />
            ) : null}
          </Group>
        </View>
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

/** Draft while it holds something unfinished, else when it opens again. */
function StartRow({
  opensOn,
  onOpen,
}: {
  opensOn: string | null;
  onOpen: () => void;
}) {
  const { started } = useSemesterDraft();
  return (
    <Row
      size="compact"
      setting="new-semester"
      title={COPY.newRow}
      meta={!started && opensOn ? opensOn : undefined}
      trailing={
        started ? (
          <View style={styles.trailing}>
            <Chip label={SEMESTER_PAGE_WORDS.draft} />
            {opens}
          </View>
        ) : (
          opens
        )
      }
      onOpen={onOpen}
    />
  );
}

/**
 * Start a new semester, as its own screen: web's new page, in its order and
 * words. Back keeps the draft; Discard draft asks first.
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
      bar={{ backTo: COPY.title }}

      header={<Header title={COPY.newTitle} picture="bunting" />}
    >
      <AtInset style={styles.form}>
        {semester.started ? (
          <View style={styles.discard}>
            <LinkButton
              label={SEMESTER_PAGE_WORDS.discardDraft}
              onPress={() => semester.setDiscarding(true)}
            />
          </View>
        ) : null}
        <Field label={COPY.nameLabel}>
          <TextField
            value={semester.draft.label}
            placeholder={COPY.namePlaceholder}
            onChangeText={(label) => semester.update({ label })}
          />
        </Field>
        <Group>
          <Row
            size="compact"
            title={COPY.firstDay}
            trailing={
              <DateField
                size="small"
                label={COPY.firstDay}
                placeholder={COPY.firstDayPlaceholder}
                value={semester.form.start || null}
                max={semester.form.end || undefined}
                onChange={(day) => semester.update({ start: day })}
              />
            }
          />
          <Row
            size="compact"
            title={COPY.lastDay}
            trailing={
              <DateField
                size="small"
                label={COPY.lastDay}
                placeholder={COPY.lastDayPlaceholder}
                value={semester.form.end || null}
                min={semester.form.start || undefined}
                onChange={(day) => semester.update({ end: day })}
              />
            }
          />
          {canPromote ? (
            <Row
              size="compact"
              wrap
              title={COPY.promoteLabel(semester.pledgeTerm)}
              trailing={
                <Switch
                  track="semester-screen: promote label"
                  label={COPY.promoteLabel(semester.pledgeTerm)}
                  checked={semester.draft.promoteNewMembers}
                  disabled={hold !== null || semester.pending}
                  onCheckedChange={(on) =>
                    semester.update({ promoteNewMembers: on })
                  }
                />
              }
            />
          ) : null}
        </Group>
        <View style={styles.action}>
          <Button
            variant="main"
            label={COPY.submit}
            unmet={hold ?? semester.form.unmet}
            pending={semester.pending}
            onPress={() => semester.setConfirming(true)}
          />
        </View>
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
              label={COPY.submit}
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
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  discard: { alignItems: "flex-end" },
  action: { alignItems: "flex-start" },
});
