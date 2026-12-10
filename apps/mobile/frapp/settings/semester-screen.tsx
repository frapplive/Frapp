import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { formatDay, localIsoDate } from "@repo/formatting";
import {
  SEMESTER_PAGE_WORDS,
  errorCopy,
  newSemesterForm,
  usePermissionList,
  useSemesterArchives,
  useSemesterDraft,
  useSemesterPledgeTerm,
  useSemesterRollover,
  type SettingsPageView,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  SEMESTER_ROLLOVER_PERMISSIONS,
  SEMESTER_SETTINGS_COPY as COPY,
  can,
  canAll,
  currentSemesterStart,
  dayAfter,
  semesterRolloverOpensOn,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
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
  const canStart = canAll(SEMESTER_ROLLOVER_PERMISSIONS, permissions);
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
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={COPY.title}
        />
      }
    >
      <View style={styles.groups}>
        <View>
          <SectionHeader title={COPY.thisSemester} />
          <Group>
            <Row
              size="compact"
              title={COPY.currentRow}
              meta={
                status === "ready"
                  ? SEMESTER_PAGE_WORDS.since(currentSemesterStart(list))
                  : undefined
              }
            />
            {canStart ? (
              <StartRow
                opensOn={
                  status === "ready" ? semesterRolloverOpensOn(list) : null
                }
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
            <EmptyLine line={COPY.noArchives} />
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
      title={COPY.newRow}
      meta={
        !started && opensOn
          ? COPY.opensOn(formatDay(opensOn) ?? opensOn)
          : undefined
      }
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
  const { draft, started, update, clear } = useSemesterDraft();
  const pledgeTerm = useSemesterPledgeTerm();
  const rollover = useSemesterRollover();
  const { hold } = usePaidWriteHold();
  const [confirming, setConfirming] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const form = newSemesterForm({
    draft,
    status: archives.status,
    archives: archives.archives,
    today: localIsoDate(new Date()),
  });
  // A draft kept from a viewer who could promote is never sent by one who can't.
  const promoting = draft.promoteNewMembers && canPromote;
  const promote = promoting ? { pledgeTerm } : null;
  // Gone back while the start was out: going back again would leave Semester too.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const nextDay = form.end ? dayAfter(form.end) : null;

  const start = () => {
    setConfirming(false);
    const sent = { name: form.name, promote };
    rollover
      .mutateAsync({
        label: form.name,
        start_date: form.start,
        end_date: form.end,
        promote_new_members: promoting,
      })
      .then(() => {
        clear();
        toast({
          line: `${COPY.started}. ${COPY.startedBody(sent.name, sent.promote)}`,
        });
        if (!mounted.current) return;
        if (router.canGoBack()) router.back();
        else router.replace(settingsPageRoute({ id: "semester" }));
      })
      .catch((error: unknown) =>
        toast({
          line: `${COPY.failed}. ${errorCopy(error, COPY.failedFallback, {
            serverWritesForMembers: true,
          })}`,
        }),
      );
  };

  return (
    <Screen
      header={<Header lead="back" backTo={COPY.title} title={COPY.newTitle} />}
    >
      <View style={styles.form}>
        {started ? (
          <View style={styles.discard}>
            <LinkButton
              label={SEMESTER_PAGE_WORDS.discardDraft}
              onPress={() => setDiscarding(true)}
            />
          </View>
        ) : null}
        <Field label={COPY.nameLabel}>
          <TextField
            value={draft.label}
            placeholder={COPY.namePlaceholder}
            onChangeText={(label) => update({ label })}
          />
        </Field>
        <Group>
          <Row
            size="compact"
            title={COPY.firstDay}
            trailing={
              <DateField
                size="chip"
                label={COPY.firstDay}
                placeholder={COPY.firstDayPlaceholder}
                value={form.start || null}
                max={form.end || undefined}
                onChange={(day) => update({ start: day })}
              />
            }
          />
          <Row
            size="compact"
            title={COPY.lastDay}
            trailing={
              <DateField
                size="chip"
                label={COPY.lastDay}
                placeholder={COPY.lastDayPlaceholder}
                value={form.end || null}
                min={form.start || undefined}
                onChange={(day) => update({ end: day })}
              />
            }
          />
          {canPromote ? (
            <Row
              size="compact"
              title={COPY.promoteLabel(pledgeTerm)}
              trailing={
                <Switch
                  label={COPY.promoteLabel(pledgeTerm)}
                  checked={draft.promoteNewMembers}
                  disabled={hold !== null || rollover.isPending}
                  onCheckedChange={(on) => update({ promoteNewMembers: on })}
                />
              }
            />
          ) : null}
        </Group>
        <View style={styles.action}>
          <Button
            variant="main"
            label={COPY.submit}
            unmet={hold ?? form.unmet}
            pending={rollover.isPending}
            onPress={() => setConfirming(true)}
          />
        </View>
      </View>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={COPY.confirmTitle(form.name)}
        line={COPY.confirmBody(
          form.name,
          SEMESTER_PAGE_WORDS.range(form.start, form.end),
          nextDay ? formatDay(nextDay) : null,
          promote,
        )}
        actions={
          <>
            <Button
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setConfirming(false)}
            />
            <Button
              size="base"
              variant="main"
              label={COPY.submit}
              onPress={start}
            />
          </>
        }
      />
      <Dialog
        open={discarding}
        onClose={() => setDiscarding(false)}
        title={SEMESTER_PAGE_WORDS.discardTitle}
        line={SEMESTER_PAGE_WORDS.discardLine}
        actions={
          <>
            <Button
              size="base"
              label={SEMESTER_PAGE_WORDS.keep}
              onPress={() => setDiscarding(false)}
            />
            <Button
              size="base"
              variant="quietDanger"
              label={SEMESTER_PAGE_WORDS.discard}
              onPress={() => {
                setDiscarding(false);
                clear();
              }}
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
