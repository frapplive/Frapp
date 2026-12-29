import { useState } from "react";
import { useChatOnly } from "@repo/hooks";
import { StyleSheet, Text, View } from "react-native";
import {
  CONTROL_WORDS,
  schoolPiecesLine,
  type SchoolPage,
} from "@repo/validation";
import {
  COUNCIL_RECRUITMENT_WORDS as RECRUITMENT,
  councilCandidateName,
} from "@repo/hooks/council-recruitment";
import {
  COUNCIL_SCHOOL_WORDS as WORDS,
  SCHOOL_PAGE_WORDS,
  schoolCandidateLines,
  schoolChapterLine,
  schoolPageStats,
  schoolShareName,
  schoolSharePlaceholder,
  schoolShareStanding,
  type CouncilSchool,
  type SchoolShare,
} from "@repo/hooks/council-school";
import {
  canShareWithSchool,
  useSchoolPageView,
  useSchoolShareForm,
  useSchoolShares,
  useStopSharing,
} from "@repo/hooks/use-council-school";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { useShellAccess } from "../shell/use-shell-access";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { type MenuEntry } from "@repo/ui/phone/menu";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Sheet } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { ViewWord } from "@repo/ui/phone/view-word";

/**
 * "The school" on a council's People, on the phone (#8827, boards sc-p1 and
 * sc-p2): web's `frapp/council/school-section.tsx` on the same hooks. The
 * school addresses the council shares with, what each sees and whether they
 * have opened it; a row opens its ticks, and its "..." stops sharing.
 */
export function SchoolSection() {
  const { access } = useShellAccess();
  const allowed = canShareWithSchool(access);
  // A council that isn't paying can stop sharing, and nothing else here.
  const readOnly = useChatOnly();
  const school = useSchoolShares({ enabled: allowed });
  const stop = useStopSharing(tellAs("School section"));
  const [editing, setEditing] = useState<SchoolShare | "new" | null>(null);
  if (!allowed) return null;
  if (!school.data) {
    return school.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={school.error}
        onRetry={() => void school.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonHeading />
        <Group>
          <SkeletonRow />
        </Group>
      </Skeleton>
    );
  }
  const { shares } = school.data;
  const entriesOf = (share: SchoolShare): MenuEntry[] => [
    ...(readOnly
      ? []
      : [
          {
            label: WORDS.change,
            icon: "edit" as const,
            onSelect: () => setEditing(share),
          },
        ]),
    {
      label: WORDS.stop,
      icon: "close",
      danger: true,
      onSelect: () => stop.ask(share),
    },
  ];
  return (
    <View>
      <SectionHeader
        title={WORDS.section}
        count={shares.length > 0 ? shares.length : undefined}
        action={
          readOnly || shares.length === 0 ? undefined : (
            <LinkButton label={WORDS.add} onPress={() => setEditing("new")} />
          )
        }
      />
      {shares.length === 0 ? (
        <Group>
          <EmptyPlace
            place="schoolShares"
            onAdd={readOnly ? undefined : () => setEditing("new")}
          />
        </Group>
      ) : (
        <Group>
          {shares.map((share) => (
            <Row
              key={share.id}
              lead={
                <Face
                  name={null}
                  shape="notice"
                  symbol="school"
                  symbolTint={color.text}
                />
              }
              title={schoolShareName(share)}
              meta={schoolPiecesLine(share.pieces)}
              detail={schoolShareStanding(share)}
              track="Open school address"
              onOpen={() => setEditing(share)}
              menu={entriesOf(share)}
              more
            />
          ))}
        </Group>
      )}
      {editing ? (
        <ShareSheet
          key={editing === "new" ? "new" : editing.id}
          share={editing === "new" ? null : editing}
          school={school.data}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <Dialog
        track="Stop sharing with a school address"
        open={stop.asking}
        onClose={stop.cancel}
        title={stop.title}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={stop.cancel}
            />
            <Button
              variant="danger"
              label={WORDS.stop}
              pending={stop.pending}
              onPress={stop.confirm}
            />
          </>
        }
      />
    </View>
  );
}

/**
 * Add a school address, or change what one sees. See their page draws the
 * page those ticks make in the sheet's place, with the way back to them.
 */
function ShareSheet({
  share,
  school,
  onClose,
}: {
  share: SchoolShare | null;
  school: CouncilSchool;
  onClose: () => void;
}) {
  /** On their page, or `null` before the first look at it. */
  const [look, setLook] = useState<boolean | null>(null);
  const looking = look === true;
  const form = useSchoolShareForm({
    share,
    school,
    previewing: looking,
    onSaved: onClose,
  });
  useFailureToast(form.failure, {
    track: "school-section: not saved",
    retry: form.save,
  });
  const { page, failed, error, retry } = form.preview;
  return (
    <Sheet
      open
      track={share ? WORDS.change : WORDS.addTitle}
      onClose={() => {
        if (!form.pending) onClose();
      }}
      title={
        looking
          ? WORDS.preview
          : share
            ? schoolShareName(share)
            : WORDS.addTitle
      }
      height={looking ? "tall" : "fit"}
      onStepBack={looking ? () => setLook(false) : undefined}
      changed={form.changed}
      commit={
        looking
          ? undefined
          : {
              label: share ? WORDS.save : WORDS.add,
              pending: form.pending,
              unmet: form.unmet,
              onPress: form.save,
            }
      }
      options={
        looking ? undefined : (
          <Button
            variant="quiet"
            symbol="viewAs"
            label={WORDS.seePage}
            onPress={() => setLook(true)}
          />
        )
      }
    >
      {looking ? (
        page ? (
          <Preview page={page} />
        ) : failed ? (
          <ErrorCard
            title={WORDS.previewFailed}
            error={error}
            onRetry={retry}
          />
        ) : (
          <Skeleton label={WORDS.preview}>
            <Group>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </Group>
          </Skeleton>
        )
      ) : (
        <View style={styles.form}>
          {share ? null : (
            <Field label={WORDS.address} error={form.problem}>
              <TextField
                value={form.email}
                // Not on the way back from their page: the keyboard would
                // cover the ticks.
                autoFocus={look === null}
                maxLength={320}
                placeholder={schoolSharePlaceholder(school.domains)}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                keyboardType="email-address"
                onChangeText={form.setEmail}
                onBlur={() => form.checkAddress()}
              />
            </Field>
          )}
          {form.groups.map((group) => (
            <View key={group.title}>
              <SectionHeader title={group.title} />
              <Group>
                {group.pieces.map(({ piece, label, column }) => (
                  <View
                    key={piece}
                    style={[styles.tick, column && styles.column]}
                  >
                    <Checkbox
                      track={`Share with school: ${piece}`}
                      checked={form.isTicked(piece)}
                      onCheckedChange={(on) => form.toggle(piece, on)}
                    >
                      {label}
                    </Checkbox>
                  </View>
                ))}
              </Group>
            </View>
          ))}
          {share && form.problem ? (
            <GroupNote tone="bad" alert>
              {form.problem}
            </GroupNote>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

/** How many people or chapters the preview draws of each list. */
const PREVIEW_ROWS = 20;

/** The school's page on a phone, from what the council's preview read. */
function Preview({ page }: { page: SchoolPage }) {
  const { views, view, setView } = useSchoolPageView(page);
  const stats = schoolPageStats(page);
  const candidates = page.candidates ?? [];
  const chapters = page.chapters ?? [];
  const officers = page.officers ?? [];
  const list = { candidates, chapters, officers };
  const total = view ? list[view].length : 0;
  if (stats.length === 0 && !view) {
    return <EmptyLine line={SCHOOL_PAGE_WORDS.nothing} />;
  }
  return (
    <View style={styles.form}>
      {stats.length > 0 ? (
        <View style={styles.stats}>
          {stats.map((stat) => (
            <View
              key={stat.key}
              accessible
              accessibilityLabel={`${stat.value} ${stat.label}`}
            >
              <Text style={styles.number}>{stat.value.toLocaleString()}</Text>
              <Text style={styles.rest}>{stat.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {view && views.length > 1 ? (
        <ViewWord
          label={SCHOOL_PAGE_WORDS.views}
          views={views}
          value={view}
          onChange={setView}
        />
      ) : null}
      {view && total === 0 ? (
        <EmptyLine
          line={
            view === "candidates"
              ? SCHOOL_PAGE_WORDS.nobodyYet
              : view === "chapters"
                ? RECRUITMENT.noChapters
                : SCHOOL_PAGE_WORDS.noOfficers
          }
        />
      ) : null}
      {total > 0 ? (
        <Group>
          {view === "candidates"
            ? candidates.slice(0, PREVIEW_ROWS).map((person) => {
                const name = councilCandidateName(person);
                const lines = schoolCandidateLines(person);
                return (
                  <Row
                    key={person.id}
                    lead={<Face name={name} />}
                    title={name}
                    meta={
                      [lines.meta, lines.contact].filter(Boolean).join(" · ") ||
                      undefined
                    }
                    detail={lines.picks || undefined}
                    wrap
                  />
                );
              })
            : view === "chapters"
              ? chapters
                  .slice(0, PREVIEW_ROWS)
                  .map((chapter) => (
                    <Row
                      key={chapter.id}
                      lead={
                        <ChapterMark
                          name={chapter.name}
                          text={chapter.mark_text}
                          size="wide"
                          tone="neutral"
                        />
                      }
                      title={chapter.name}
                      meta={schoolChapterLine(chapter)}
                    />
                  ))
              : officers.map((officer, at) => (
                  <Row
                    key={at}
                    lead={<Face name={officer.name} />}
                    title={officer.name}
                    meta={officer.title ?? undefined}
                  />
                ))}
        </Group>
      ) : null}
      {view !== "officers" && total > PREVIEW_ROWS ? (
        <Text style={styles.rest}>
          {SCHOOL_PAGE_WORDS.more(total - PREVIEW_ROWS)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  tick: { paddingHorizontal: space[3.5] },
  column: { paddingLeft: space[10] },
  rest: { ...text("meta"), color: color.textMuted },
  stats: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: size.screenInset,
  },
  number: {
    ...text("title"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
